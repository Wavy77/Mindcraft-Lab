package com.wavy.andynative.ipc;

import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.io.*;
import java.net.*;
import java.nio.channels.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import static org.junit.jupiter.api.Assertions.*;

class LocalIpcServerTest {
    @Test @Timeout(15) void aSlowReaderCannotBlockTheBroadcastingGameThread() throws Exception {
        Path directory=Files.createTempDirectory(Path.of("/private/tmp"),"andy-ipc-test-");
        try(var server=new LocalIpcServer(directory.resolve("body.sock"),"unit-test-only")) {
            server.start();
            try(var client=SocketChannel.open(StandardProtocolFamily.UNIX)) {
                client.connect(UnixDomainSocketAddress.of(directory.resolve("body.sock")));
                var input=new BufferedReader(Channels.newReader(client,StandardCharsets.UTF_8));
                var output=new BufferedWriter(Channels.newWriter(client,StandardCharsets.UTF_8));
                var auth=new JsonObject();auth.addProperty("token","unit-test-only");auth.addProperty("peer_role","COGNITION");
                output.write(ProtocolEnvelope.create(1,"hello",auth).encode());output.newLine();output.flush();
                assertEquals("ack",ProtocolEnvelope.decode(input.readLine()).type());
                var payload=new JsonObject();payload.addProperty("data","x".repeat(128_000));
                assertTimeoutPreemptively(Duration.ofSeconds(3),()->{
                    for(int i=0;i<200;i++){payload.addProperty("n",i);server.broadcast("state.telemetry",payload);}
                    var terminal=new JsonObject();terminal.addProperty("state","succeeded");server.broadcast("task.status",terminal);
                });
                boolean terminal=false;
                for(int i=0;i<5;i++) {
                    var frame=ProtocolEnvelope.decode(input.readLine());
                    if(frame.type().equals("task.status")){terminal=true;break;}
                }
                assertTrue(terminal,"reliable terminal status survives telemetry coalescing");
            }
        } finally{Files.deleteIfExists(directory.resolve("body.sock"));Files.deleteIfExists(directory);}
    }
}
