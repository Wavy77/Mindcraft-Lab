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
import java.nio.channels.SocketChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

public final class LocalIpcClient implements Closeable {
    private final Path socketPath;
    private final String sharedSecret;
    private final String peerRole;
    private final AtomicLong sequence = new AtomicLong();
    private final AtomicBoolean connected = new AtomicBoolean();
    private final AtomicReference<Consumer<ProtocolEnvelope>> messageListener = new AtomicReference<>(ignored -> {});
    private SocketChannel channel;
    private BufferedWriter writer;

    public LocalIpcClient(Path socketPath, String sharedSecret, String peerRole) {
        this.socketPath = socketPath;
        this.sharedSecret = sharedSecret;
        this.peerRole = peerRole;
    }

    public synchronized boolean connect() {
        if (connected.get()) {
            return true;
        }
        try {
            channel = SocketChannel.open(StandardProtocolFamily.UNIX);
            channel.connect(UnixDomainSocketAddress.of(socketPath));
            writer = new BufferedWriter(Channels.newWriter(channel, StandardCharsets.UTF_8));
            connected.set(true);
            JsonObject hello = new JsonObject();
            hello.addProperty("token", sharedSecret);
            hello.addProperty("peer_role", peerRole);
            send("hello", hello);
            startReader(channel);
            return true;
        } catch (IOException error) {
            connected.set(false);
            return false;
        }
    }

    public boolean isConnected() {
        return connected.get();
    }

    public void setMessageListener(Consumer<ProtocolEnvelope> listener) {
        messageListener.set(listener == null ? ignored -> {} : listener);
    }

    public synchronized boolean send(String type, JsonObject payload) {
        if (!connected.get() || writer == null) {
            return false;
        }
        try {
            ProtocolEnvelope envelope = ProtocolEnvelope.create(sequence.incrementAndGet(), type, payload);
            writer.write(envelope.encode());
            writer.newLine();
            writer.flush();
            return true;
        } catch (IOException error) {
            closeQuietly();
            return false;
        }
    }

    private void startReader(SocketChannel socket) {
        Thread.ofPlatform().name("andy-native-ipc-client-reader").daemon(true).start(() -> {
            try {
                BufferedReader reader = new BufferedReader(Channels.newReader(socket, StandardCharsets.UTF_8));
                String line;
                while ((line = reader.readLine()) != null) {
                    try {
                        messageListener.get().accept(ProtocolEnvelope.decode(line));
                    } catch (RuntimeException ignored) {
                        // A malformed or irrelevant message must not interrupt live operator input.
                    }
                }
            } catch (IOException ignored) {
            } finally {
                closeQuietly();
            }
        });
    }

    private synchronized void closeQuietly() {
        connected.set(false);
        if (channel != null) {
            try {
                channel.close();
            } catch (IOException ignored) {
            }
        }
        channel = null;
        writer = null;
    }

    @Override
    public void close() {
        closeQuietly();
    }
}
