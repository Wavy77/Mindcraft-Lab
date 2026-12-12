package com.wavy.conceptgrid;

import java.util.*;

/** Small output-only encoder; HTTP inputs use standard URL-encoded parameters. */
final class Json {
    static Map<String,Object> obj(Object... entries) {
        var map=new LinkedHashMap<String,Object>();
        for(int i=0;i<entries.length;i+=2)map.put((String)entries[i],entries[i+1]);
        return map;
    }
    static String encode(Object value) {
        if(value==null)return "null";
        if(value instanceof String s)return quote(s);
        if(value instanceof Number n){if(!Double.isFinite(n.doubleValue()))throw new IllegalArgumentException("Nonfinite JSON number");return n.toString();}
        if(value instanceof Boolean)return value.toString();
        if(value instanceof Map<?,?> map){var parts=new ArrayList<String>();map.forEach((k,v)->parts.add(quote(k.toString())+":"+encode(v)));return "{"+String.join(",",parts)+"}";}
        if(value instanceof Iterable<?> list){var parts=new ArrayList<String>();list.forEach(v->parts.add(encode(v)));return "["+String.join(",",parts)+"]";}
        throw new IllegalArgumentException("Unsupported JSON value "+value.getClass());
    }
    private static String quote(String s) {
        var out=new StringBuilder("\"");
        for(char c:s.toCharArray())switch(c){
            case '"' -> out.append("\\\"");case '\\' -> out.append("\\\\");case '\n' -> out.append("\\n");
            case '\r' -> out.append("\\r");case '\t' -> out.append("\\t");
            default -> {if(c<32)out.append(String.format("\\u%04x",(int)c));else out.append(c);}
        }
        return out.append('"').toString();
    }
    private Json() {}
}
