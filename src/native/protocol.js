import { randomUUID } from 'node:crypto';

export const PROTOCOL_VERSION = 1;

export function makeEnvelope({ sequence, type, payload = {}, sessionId, correlationId = randomUUID(), sourceNanos }) {
    if (!Number.isSafeInteger(sequence) || sequence < 1) {
        throw new TypeError('sequence must be a positive safe integer');
    }
    if (typeof type !== 'string' || type.length === 0) {
        throw new TypeError('type is required');
    }
    return {
        protocol_version: PROTOCOL_VERSION,
        schema_version: 1,
        session_id: sessionId,
        sequence,
        correlation_id: correlationId,
        // Decimal string preserves nanosecond precision across JavaScript's 53-bit number boundary.
        // Gson's getAsLong accepts this representation on the Fabric side.
        source_nanos: sourceNanos ?? process.hrtime.bigint().toString(),
        type,
        payload,
    };
}

export function validateEnvelope(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('protocol message must be a JSON object');
    }
    if (value.protocol_version !== PROTOCOL_VERSION) {
        throw new Error(`unsupported protocol version: ${value.protocol_version}`);
    }
    if (!Number.isSafeInteger(value.sequence) || value.sequence < 1) {
        throw new TypeError('protocol sequence is invalid');
    }
    if (typeof value.type !== 'string' || !value.payload || typeof value.payload !== 'object') {
        throw new TypeError('protocol type/payload is invalid');
    }
    return value;
}
