package com.wavy.andynative.config;

import java.util.Locale;

public enum ClientRole {
    DISABLED,
    OPERATOR,
    BODY;

    public static ClientRole parse(String value) {
        if (value == null || value.isBlank()) {
            return DISABLED;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return DISABLED;
        }
    }
}
