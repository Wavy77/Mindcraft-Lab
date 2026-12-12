package com.wavy.andynative.ipc;
import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class OutboundMailboxTest {
    static ProtocolEnvelope message(long n,String type){var payload=new JsonObject();payload.addProperty("n",n);return ProtocolEnvelope.create(n,type,payload);}
    @Test void coalescesQueuedObservationsButKeepsControlOrderAndSnapshotIsolation() throws Exception {
        var box=new OutboundMailbox(4);var old=message(1,"state.telemetry");box.offer(old);old.payload().addProperty("n",99);
        box.offer(message(2,"ack"));box.offer(message(3,"state.telemetry"));box.offer(message(4,"task.status"));
        assertEquals(2,box.take().sequence());assertEquals(3,box.take().sequence());assertEquals(4,box.take().sequence());
        box.offer(old);assertEquals(99,box.take().payload().get("n").getAsInt());
        var immutable=message(5,"ack");box.offer(immutable);immutable.payload().addProperty("n",100);assertEquals(5,box.take().payload().get("n").getAsInt());
    }
    @Test void correlatedStateRepliesSurviveTelemetryCoalescingAndTakePriorityOverObservations() throws Exception {
        var box = new OutboundMailbox(3);
        var first = message(2, "state.telemetry");
        first.payload().addProperty("state_request_id", "first");
        var second = message(5, "state.telemetry");
        second.payload().addProperty("state_request_id", "second");
        assertTrue(box.offer(message(1, "perception.raycast")));
        assertTrue(box.offer(first));
        assertTrue(box.offer(message(3, "state.telemetry")));
        assertTrue(box.offer(message(4, "state.telemetry")));
        assertTrue(box.offer(second));
        assertTrue(box.offer(message(6, "state.telemetry")));
        assertEquals("first", box.take().payload().get("state_request_id").getAsString());
        assertEquals("second", box.take().payload().get("state_request_id").getAsString());
        assertEquals(6, box.take().sequence());
    }
    @Test void slowOutputCannotBlockProducerAndReliableOverflowIsExplicit() {
        var box=new OutboundMailbox(2);assertTrue(box.offer(message(1,"ack")));assertTrue(box.offer(message(2,"task.status")));
        assertTrue(box.offer(message(3,"state.telemetry")));assertFalse(box.offer(message(4,"ack")));
        box.close();assertFalse(box.offer(message(5,"ack")));
    }
    @Test void closeWakesWaitingWriter() throws Exception {
        var box=new OutboundMailbox(2);var finished=new java.util.concurrent.CountDownLatch(1);
        var thread=Thread.ofPlatform().start(()->{try{assertNull(box.take());finished.countDown();}catch(InterruptedException e){throw new RuntimeException(e);}});
        box.close();assertTrue(finished.await(1,java.util.concurrent.TimeUnit.SECONDS));thread.join();
    }
}
