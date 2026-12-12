package com.wavy.andynative.ipc;

import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.util.ArrayDeque;
import java.util.Set;

/** Bounded peer output; replace queued observations, preserve ordered control replies. Never waits for I/O. */
final class OutboundMailbox {
    private static final Set<String> LATEST=Set.of("state.telemetry","concept.activation.telemetry","perception.self_velocity","perception.raycast");
    private final int capacity;private final ArrayDeque<ProtocolEnvelope> queue=new ArrayDeque<>();private boolean closed;
    OutboundMailbox(int capacity){this.capacity=capacity;}
    synchronized boolean offer(ProtocolEnvelope e) {
        if(closed)return false;
        boolean replaceable = replaceable(e);
        if (replaceable) queue.removeIf(old -> old.type().equals(e.type()) && replaceable(old));
        if(queue.size()>=capacity) {
            // Telemetry must not displace control acknowledgements or task status.
            if (replaceable) return true;
            var oldestObservation = queue.stream().filter(OutboundMailbox::replaceable).findFirst();
            if (oldestObservation.isEmpty()) return false;
            queue.remove(oldestObservation.get());
        }
        queue.addLast(new ProtocolEnvelope(e.protocolVersion(),e.sessionId(),e.sequence(),e.correlationId(),e.sourceNanos(),e.type(),e.payload().deepCopy()));
        notifyAll();return true;
    }
    private static boolean replaceable(ProtocolEnvelope envelope) {
        return LATEST.contains(envelope.type())
            && !(envelope.type().equals("state.telemetry") && envelope.payload().has("state_request_id"));
    }
    synchronized ProtocolEnvelope take() throws InterruptedException {
        while(queue.isEmpty()&&!closed)wait();return queue.pollFirst();
    }
    synchronized void close(){closed=true;queue.clear();notifyAll();}
}
