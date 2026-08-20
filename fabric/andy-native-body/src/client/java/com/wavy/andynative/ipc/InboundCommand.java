package com.wavy.andynative.ipc;

import com.wavy.andynative.protocol.ProtocolEnvelope;

public record InboundCommand(LocalIpcServer.Peer peer, ProtocolEnvelope envelope, long receivedNanos) {
}
