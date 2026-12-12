package com.wavy.andynative.ipc;

import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.net.StandardProtocolFamily;
import java.net.UnixDomainSocketAddress;
import java.nio.channels.Channels;
import java.nio.channels.ServerSocketChannel;
import java.nio.channels.SocketChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class LocalIpcServer implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/ipc_server");
    private static final int MAX_LINE_LENGTH = 1_000_000;

    private final Path socketPath;
    private final String sharedSecret;
    private static final int COMMAND_QUEUE_CAPACITY = 4096;
    private final BlockingQueue<InboundCommand> commands = new ArrayBlockingQueue<>(COMMAND_QUEUE_CAPACITY);
    private final Set<Peer> peers = ConcurrentHashMap.newKeySet();
    private final AtomicBoolean running = new AtomicBoolean();
    private final AtomicLong outboundSequence = new AtomicLong();
    private ServerSocketChannel server;
    private Thread acceptThread;

    public LocalIpcServer(Path socketPath, String sharedSecret) {
        this.socketPath = socketPath;
        this.sharedSecret = sharedSecret;
    }

    public void start() throws IOException {
        if (!running.compareAndSet(false, true)) {
            return;
        }
        Files.createDirectories(socketPath.getParent());
        rejectActiveBodyOrDeleteStaleSocket();
        server = ServerSocketChannel.open(StandardProtocolFamily.UNIX);
        server.bind(UnixDomainSocketAddress.of(socketPath));
        try {
            Files.setPosixFilePermissions(
                socketPath,
                EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE)
            );
        } catch (UnsupportedOperationException ignored) {
            // Windows named-pipe support is implemented behind a later transport.
        }
        acceptThread = Thread.ofPlatform().name("andy-native-ipc-accept").daemon(true).start(this::acceptLoop);
        LOGGER.info("Andy body IPC listening at {}", socketPath);
    }

    public InboundCommand poll() {
        return commands.poll();
    }

    public int peerCount() {
        return peers.size();
    }

    public void send(Peer peer,String type,JsonObject payload) {
        peer.send(ProtocolEnvelope.create(outboundSequence.incrementAndGet(),type,payload));
    }

    public void broadcast(String type, JsonObject payload) {
        ProtocolEnvelope envelope = ProtocolEnvelope.create(outboundSequence.incrementAndGet(), type, payload);
        for (Peer peer : peers) {
            if (peer.authenticated()) {
                peer.send(envelope);
            }
        }
    }

    private void acceptLoop() {
        while (running.get()) {
            try {
                SocketChannel channel = server.accept();
                Peer peer = new Peer(channel);
                peers.add(peer);
                Thread.ofPlatform().name("andy-native-ipc-peer").daemon(true).start(() -> readLoop(peer));
            } catch (IOException error) {
                if (running.get()) {
                    LOGGER.warn("IPC accept failed", error);
                }
            }
        }
    }

    private void readLoop(Peer peer) {
        try (peer) {
            String line;
            while (running.get() && (line = peer.reader.readLine()) != null) {
                if (line.length() > MAX_LINE_LENGTH) {
                    throw new IOException("IPC line exceeds limit");
                }
                ProtocolEnvelope envelope;
                try {
                    envelope = ProtocolEnvelope.decode(line);
                } catch (RuntimeException error) {
                    peer.sendError(0, "MALFORMED_MESSAGE");
                    continue;
                }
                if (envelope.protocolVersion() != ProtocolEnvelope.CURRENT_VERSION) {
                    peer.sendError(envelope.sequence(), "UNSUPPORTED_PROTOCOL");
                    continue;
                }
                if (!peer.authenticated()) {
                    if (!"hello".equals(envelope.type()) || !authenticate(peer, envelope)) {
                        peer.sendError(envelope.sequence(), "AUTHENTICATION_FAILED");
                        break;
                    }
                    peer.sendAck(envelope, 0L);
                    continue;
                }
                if (envelope.sequence() <= peer.lastInboundSequence) {
                    peer.sendError(envelope.sequence(), "OUT_OF_ORDER_SEQUENCE");
                    continue;
                }
                peer.lastInboundSequence = envelope.sequence();
                if (!commands.offer(new InboundCommand(peer, envelope, System.nanoTime()))) {
                    peer.sendError(envelope.sequence(), "COMMAND_QUEUE_FULL");
                }
            }
        } catch (IOException error) {
            if (running.get()) {
                LOGGER.info("IPC peer disconnected: {}", error.getMessage());
            }
        } finally {
            peers.remove(peer);
        }
    }

    private boolean authenticate(Peer peer, ProtocolEnvelope envelope) {
        JsonObject payload = envelope.payload();
        String token = payload.has("token") ? payload.get("token").getAsString() : "";
        if (!sharedSecret.equals(token)) {
            return false;
        }
        peer.role = payload.has("peer_role") ? payload.get("peer_role").getAsString() : "unknown";
        peer.lastInboundSequence = envelope.sequence();
        peer.authenticated.set(true);
        return true;
    }

    private void rejectActiveBodyOrDeleteStaleSocket() throws IOException {
        if (!Files.exists(socketPath)) return;
        try (SocketChannel probe = SocketChannel.open(StandardProtocolFamily.UNIX)) {
            probe.connect(UnixDomainSocketAddress.of(socketPath));
            throw new IOException("Another Andy BODY is already listening at " + socketPath);
        } catch (java.net.ConnectException staleSocket) {
            Files.delete(socketPath);
        }
    }

    @Override
    public void close() {
        if (!running.compareAndSet(true, false)) {
            return;
        }
        for (Peer peer : peers) {
            try {
                peer.close();
            } catch (IOException ignored) {
            }
        }
        peers.clear();
        if (server != null) {
            try {
                server.close();
            } catch (IOException ignored) {
            }
        }
        try {
            Files.deleteIfExists(socketPath);
        } catch (IOException ignored) {
        }
    }

    public final class Peer implements Closeable {
        private final SocketChannel channel;
        private final BufferedReader reader;
        private final BufferedWriter writer;
        private final AtomicBoolean authenticated = new AtomicBoolean();
        private final AtomicBoolean closed = new AtomicBoolean();
        private final OutboundMailbox outbound = new OutboundMailbox(64);
        private String role = "unknown";
        private long lastInboundSequence;

        private Peer(SocketChannel channel) throws IOException {
            this.channel = channel;
            this.reader = new BufferedReader(Channels.newReader(channel, StandardCharsets.UTF_8));
            this.writer = new BufferedWriter(Channels.newWriter(channel, StandardCharsets.UTF_8));
            Thread.ofPlatform().name("andy-native-ipc-writer").daemon(true).start(this::writeLoop);
        }

        public boolean authenticated() {
            return authenticated.get();
        }

        public boolean isOpen() {
            return !closed.get();
        }

        public String role() {
            return role;
        }

        public void send(ProtocolEnvelope envelope) {
            if(!outbound.offer(envelope)) {
                LOGGER.warn("Disconnecting slow IPC peer: bounded reliable output full");
                try{close();}catch(IOException ignored){}
            }
        }
        private void writeLoop() {
            try {
                ProtocolEnvelope envelope;
                while((envelope=outbound.take())!=null) {
                    writer.write(envelope.encode());writer.newLine();writer.flush();
                }
            } catch(IOException error) {
                if(!closed.get())LOGGER.info("IPC writer closed: {}",error.getMessage());
            } catch(InterruptedException interrupted){Thread.currentThread().interrupt();}
            finally{try{close();}catch(IOException ignored){}}
        }

        public void sendAck(ProtocolEnvelope request, long acceptedTick) {
            send(ProtocolEnvelope.create(
                outboundSequence.incrementAndGet(),
                "ack",
                request.acknowledgement("accepted", acceptedTick, null)
            ));
        }

        public void sendError(long sequence, String code) {
            JsonObject payload = new JsonObject();
            payload.addProperty("ack_sequence", sequence);
            payload.addProperty("status", "rejected");
            payload.addProperty("error_code", code);
            send(ProtocolEnvelope.create(outboundSequence.incrementAndGet(), "ack", payload));
        }

        @Override
        public void close() throws IOException {
            if(closed.compareAndSet(false,true)){outbound.close();channel.close();}
        }
    }
}
