package com.wavy.andynative.motor;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;
import java.util.function.DoubleSupplier;
import java.util.function.IntSupplier;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

final class VerticalFunctionArguments {
    private VerticalFunctionArguments() {}

    static int integer(Object initial, String name) {
        Object value = initial;
        Set<Object> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        for (int depth = 0; depth <= 32; depth++) {
            if (value == null) throw new IllegalArgumentException(name + " resolved to null");
            if (value instanceof Number number) return exact(number, name);
            if (!seen.add(value)) throw new IllegalArgumentException(name + " contains a deferred-value cycle");
            if (value instanceof Supplier<?> supplier) value = supplier.get();
            else if (value instanceof IntSupplier supplier) value = supplier.getAsInt();
            else if (value instanceof LongSupplier supplier) value = supplier.getAsLong();
            else if (value instanceof DoubleSupplier supplier) value = supplier.getAsDouble();
            else throw new IllegalArgumentException(name + " must resolve to a number");
        }
        throw new IllegalArgumentException(name + " exceeded maximum deferred depth");
    }

    private static int exact(Number number, String name) {
        try {
            if (number instanceof BigInteger value) return value.intValueExact();
            if (number instanceof BigDecimal value) return value.intValueExact();
            if (number instanceof Byte || number instanceof Short || number instanceof Integer) return number.intValue();
            if (number instanceof Long value) return Math.toIntExact(value);
            double value = number.doubleValue();
            if (!Double.isFinite(value) || value != Math.rint(value)
                || value < Integer.MIN_VALUE || value > Integer.MAX_VALUE) throw new ArithmeticException();
            return (int) value;
        } catch (ArithmeticException error) {
            throw new IllegalArgumentException(name + " must resolve to an exact 32-bit integer", error);
        }
    }
}
