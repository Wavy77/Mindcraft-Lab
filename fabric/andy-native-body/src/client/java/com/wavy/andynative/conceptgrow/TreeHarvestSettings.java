package com.wavy.andynative.conceptgrow;
import com.google.gson.*;
import java.nio.file.*;
/** BODY-owned live thresholds; recognition and safety are independent. */
public final class TreeHarvestSettings {
    private double search=.65,arrival=.90,learnedArrival=.40;private Path path;
    public double searchThreshold(){return search;}
    public double arrivalThreshold(){return arrival;}
    public double learnedArrivalThreshold(){return learnedArrival;}
    public void load(Path file){path=file;if(Files.isRegularFile(file))try{apply(JsonParser.parseString(Files.readString(file)).getAsJsonObject(),false);}catch(Exception e){org.slf4j.LoggerFactory.getLogger(getClass()).warn("Ignoring invalid harvest settings",e);}}
    public void apply(JsonObject p,boolean persist){
        double a=p.has("search_threshold")?p.get("search_threshold").getAsDouble():search;
        double b=p.has("arrival_threshold")?p.get("arrival_threshold").getAsDouble():arrival;
        double learned=p.has("learned_arrival_threshold")?p.get("learned_arrival_threshold").getAsDouble():learnedArrival;
        validate(a);validate(b);validate(learned);search=a;arrival=b;learnedArrival=learned;
        if(persist&&path!=null)try{Files.createDirectories(path.getParent());var tmp=path.resolveSibling(path.getFileName()+".tmp");Files.writeString(tmp,json().toString());Files.move(tmp,path,StandardCopyOption.REPLACE_EXISTING);}catch(java.io.IOException e){throw new IllegalStateException("Cannot save harvest thresholds",e);}
    }
    static void validate(double v){if(!Double.isFinite(v)||v<.05||v>.99)throw new IllegalArgumentException("CLOSE threshold must be between 0.05 and 0.99");}
    public JsonObject json(){var o=new JsonObject();o.addProperty("search_threshold",search);o.addProperty("arrival_threshold",arrival);o.addProperty("learned_arrival_threshold",learnedArrival);return o;}
}
