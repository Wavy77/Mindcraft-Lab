package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Attention-gated block/fluid primitives. No world queries, task dispatch, or motor API. */
public final class PrimitiveConceptAttention {
    public static final int CAPACITY=8, MAX_RAW_TYPES=64;
    public static final long RANDOM_PERIOD_MS=1000;
    private record Definition(String id,String label,String block,String fluid) {}
    private record Request(String owner,String id,double e,double c,double q,double range,double count,int priority,long expires) {}
    private record Evidence(int count,double nearest,List<String> cells) {}
    private final Random random;
    private final String session=UUID.randomUUID().toString();
    private final LinkedHashMap<String,Definition> catalog=new LinkedHashMap<>();
    private final LinkedHashMap<String,Request> requests=new LinkedHashMap<>();
    private final LinkedHashMap<String,Request> randomRequests=new LinkedHashMap<>();
    private final LinkedHashMap<String,JsonObject> results=new LinkedHashMap<>();
    private final Map<String,Long> seen=new HashMap<>();
    private double intensity;
    private long nextDraw,lastAt,settingsRevision;
    private int featureEvaluations;
    public PrimitiveConceptAttention(){this(new Random());}
    public PrimitiveConceptAttention(Random random){this.random=random;resetEvidence();}
    public void resetEvidence(){catalog.clear();requests.clear();randomRequests.clear();results.clear();seen.clear();
        for(String id:List.of("LOG","LEAVES","WATER"))catalog.put(id,new Definition(id,id,"",""));lastAt=0;nextDraw=0;featureEvaluations=0;}
    public void intensity(double value){if(!Double.isFinite(value)||value<0||value>1)throw new IllegalArgumentException("intensity must be a number from 0 to 1");
        if(Double.compare(intensity,value)==0)return;intensity=value;settingsRevision++;nextDraw=0;randomRequests.clear();refreshMuted();}
    public void request(String owner,String id,double e,double c,double q,double range,double count,long expires) {
        if(owner==null||owner.isBlank()||owner.length()>80||!catalog.containsKey(id))throw new IllegalArgumentException("known primitive and request owner required");
        if(!Double.isFinite(e)||!Double.isFinite(c)||!Double.isFinite(q)||e<0||c<0||q<0||e+c+q>1e6
            ||!Double.isFinite(range)||range<=0||range>32||!Double.isFinite(count)||count<=0||count>256)throw new IllegalArgumentException("invalid primitive weights or scales");
        String key=owner+":"+id;double sum=e+c+q;
        if(sum==0){requests.remove(key);refreshMuted();return;}
        if(!requests.containsKey(key)&&requests.size()>=64)throw new IllegalArgumentException("primitive request limit reached");
        requests.put(key,new Request(owner,id,e/sum,c/sum,q/sum,range,count,100,expires));nextDraw=0;
        var previous=results.get(id);if(previous!=null){previous.addProperty("state","unavailable");previous.addProperty("valid",false);previous.addProperty("activation",0);}
    }
    public void release(String owner){requests.entrySet().removeIf(e->e.getValue().owner().equals(owner));nextDraw=0;refreshMuted();}
    public void task(String goal,long now){task(goal,false,now);}
    public void task(String goal,boolean waterTask,long now) {
        requests.entrySet().removeIf(e->Set.of("task:TREE","task:WATER").contains(e.getValue().owner()));
        if("TREE".equals(goal))for(String id:List.of("LOG","LEAVES"))requests.put("task:TREE:"+id,new Request("task:TREE",id,1,0,0,8,8,200,Long.MAX_VALUE));
        if(waterTask)requests.put("task:WATER:WATER",new Request("task:WATER","WATER",1,0,0,8,8,200,Long.MAX_VALUE));
    }
    private List<Request> explicit(long now){requests.entrySet().removeIf(e->e.getValue().expires()<now);
        var byId=new LinkedHashMap<String,Request>();
        requests.values().stream().sorted(Comparator.comparingInt(Request::priority).reversed().thenComparing(Request::owner).thenComparing(Request::id))
            .forEach(r->byId.putIfAbsent(r.id(),r));return byId.values().stream().limit(CAPACITY).toList();}
    public void observe(JsonObject view,long now) {
        lastAt=now;featureEvaluations=0;
        boolean valid=view.has("valid")&&view.get("valid").getAsBoolean()&&number(view,"coverage")>0;
        var blocks=new LinkedHashMap<String,JsonObject>();
        if(valid&&view.has("blocks"))for(var raw:view.getAsJsonArray("blocks")) {
            var hit=raw.getAsJsonObject();if(!hit.has("block")||!hit.has("distance"))continue;
            double distance=number(hit,"distance");if(!Double.isFinite(distance)||distance<0||distance>32)continue;
            String key=position(hit);blocks.putIfAbsent(key,hit);
            register(hit.get("block").getAsString(),"",now);
            String fluid=hit.has("fluid")?hit.get("fluid").getAsString():"";
            if(!fluid.isEmpty()&&!fluid.equals("empty"))register("",fluid,now);
        }
        var fixed=explicit(now);var occupied=new HashSet<String>();fixed.forEach(r->occupied.add(r.id()));
        randomRequests.entrySet().removeIf(e->occupied.contains(e.getKey())||!catalog.containsKey(e.getKey()));
        int free=CAPACITY-fixed.size();
        if(intensity==0||!valid)randomRequests.clear();
        else if(now>=nextDraw) {
            nextDraw=now+RANDOM_PERIOD_MS;randomRequests.clear();
            var candidates=new ArrayList<String>();
            for(var d:catalog.values())if(!occupied.contains(d.id())&&blocks.values().stream().anyMatch(hit->matches(d,hit)))candidates.add(d.id());
            Collections.shuffle(candidates,random);int wanted=0;
            for(int i=0;i<free;i++)if(random.nextDouble()<intensity)wanted++;
            for(int i=0;i<Math.min(wanted,candidates.size());i++) {
                String id=candidates.get(i);randomRequests.put(id,new Request("random",id,1,0,0,8,8,0,nextDraw));
            }
        }
        while(randomRequests.size()>free)randomRequests.remove(randomRequests.keySet().iterator().next());
        var active=new LinkedHashMap<String,Request>();fixed.forEach(r->active.put(r.id(),r));randomRequests.values().forEach(r->active.put(r.id(),r));
        results.clear();
        for(var d:catalog.values()) {
            var request=active.get(d.id());var out=new JsonObject();out.addProperty("state",request==null?"muted":valid?"active":"unavailable");
            out.addProperty("valid",request!=null&&valid);out.addProperty("observation_at_ms",now);out.addProperty("coverage",valid?number(view,"coverage"):0);
            out.addProperty("activation",0);out.add("weights",weights(request));out.addProperty("request_owner",request==null?"":request.owner());
            if(request!=null&&valid) {
                var ev=evidence(d,blocks.values());
                if(ev.count()==0&&number(view,"coverage")<.6){out.addProperty("state","unavailable");out.addProperty("valid",false);results.put(d.id(),out);continue;}
                double activation=0;var features=new JsonObject();
                if(request.e()>0){double value=ev.count()>0?1:0;activation+=request.e()*value;features.addProperty("existence",value);featureEvaluations++;}
                if(request.c()>0){double value=ev.count()>0?Math.max(0,1-ev.nearest()/request.range()):0;activation+=request.c()*value;features.addProperty("closeness",value);featureEvaluations++;}
                if(request.q()>0){double value=Math.min(1,ev.count()/request.count());activation+=request.q()*value;features.addProperty("quantity",value);featureEvaluations++;}
                out.addProperty("activation",Math.max(0,Math.min(1,activation)));out.add("features",features);
                var cells=new JsonArray();ev.cells().forEach(cells::add);out.add("supporting_cells",cells);
                out.addProperty("matching_blocks",ev.count());if(ev.count()>0)out.addProperty("nearest_distance",ev.nearest());
            }
            results.put(d.id(),out);
        }
    }
    private void register(String block,String fluid,long now) {
        String identity=block.isEmpty()?fluid:block;
        if(identity.equals("minecraft:air")||identity.length()>256||!identity.matches("[a-z0-9_.-]+:[a-z0-9_./-]+"))return;
        String id=(block.isEmpty()?"FLUID_":"BLOCK_")+digest(identity);
        if(!catalog.containsKey(id)&&catalog.size()>=MAX_RAW_TYPES+3) {
            var protectedIds=new HashSet<String>();requests.values().forEach(r->protectedIds.add(r.id()));protectedIds.addAll(randomRequests.keySet());
            String remove=catalog.keySet().stream().filter(k->!List.of("LOG","LEAVES","WATER").contains(k)&&!protectedIds.contains(k))
                .min(Comparator.comparingLong(k->seen.getOrDefault(k,0L))).orElse(null);
            if(remove==null)return;catalog.remove(remove);seen.remove(remove);results.remove(remove);
        }
        catalog.putIfAbsent(id,new Definition(id,identity.length()>48?identity.substring(0,45)+"…":identity,block,fluid));seen.put(id,now);
    }
    private static Evidence evidence(Definition d,Collection<JsonObject> blocks) {
        int n=0;double nearest=Double.POSITIVE_INFINITY;var cells=new ArrayList<String>();
        for(var b:blocks)if(matches(d,b)) {n++;nearest=Math.min(nearest,number(b,"distance"));cells.add(position(b));}
        return new Evidence(n,nearest,cells);
    }
    private static boolean matches(Definition d,JsonObject hit) {
        String name=hit.get("block").getAsString(),fluid=hit.has("fluid")?hit.get("fluid").getAsString():"";
        return switch(d.id()) {
            case "LOG" -> name.endsWith("_log")||name.endsWith("_wood")||name.endsWith("_stem")||name.endsWith("_hyphae");
            case "LEAVES" -> name.endsWith("_leaves");
            case "WATER" -> name.equals("minecraft:water")||fluid.contains("water");
            default -> !d.block().isEmpty()?d.block().equals(name):d.fluid().equals(fluid);
        };
    }
    public boolean supports(String id,String position){var r=results.get(id);if(r==null||!r.get("valid").getAsBoolean()||!r.has("supporting_cells"))return false;
        for(var p:r.getAsJsonArray("supporting_cells"))if(p.getAsString().equals(position))return true;return false;}
    public double activation(String id){var r=results.get(id);return r!=null&&r.get("valid").getAsBoolean()?number(r,"activation"):0;}
    public boolean active(String id){var r=results.get(id);return r!=null&&r.get("valid").getAsBoolean();}
    public JsonObject observation(String id){var r=results.get(id);if(r!=null)return r.deepCopy();var out=new JsonObject();out.addProperty("state","muted");out.addProperty("valid",false);out.addProperty("coverage",0);out.addProperty("observation_at_ms",lastAt);out.addProperty("activation",0);return out;}
    public Set<String> ids(){return new LinkedHashSet<>(catalog.keySet());}
    public JsonArray descriptors(){var out=new JsonArray();for(var d:catalog.values()) {
        var row=new JsonObject();row.addProperty("id",d.id());row.addProperty("label",d.label());row.addProperty("kind","observational");row.addProperty("group","observed");
        row.addProperty("color","#8ABADB");row.addProperty("evidence","perception");row.addProperty("block_id",d.block());row.addProperty("fluid_id",d.fluid());row.addProperty("primitive",true);out.add(row);
    }return out;}
    public JsonObject status(){var out=new JsonObject();out.addProperty("schema","andy_primitive_attention_v1");out.addProperty("session_id",session);
        out.addProperty("intensity",intensity);out.addProperty("settings_revision",settingsRevision);out.addProperty("capacity",CAPACITY);
        out.addProperty("random_period_ms",RANDOM_PERIOD_MS);out.addProperty("feature_evaluations",featureEvaluations);out.addProperty("observed_at_ms",lastAt);
        var slots=new JsonArray();for(var e:results.entrySet())if(!e.getValue().get("state").getAsString().equals("muted")) {
            var r=e.getValue().deepCopy();r.addProperty("id",e.getKey());r.addProperty("label",catalog.get(e.getKey()).label());slots.add(r);
        }
        out.add("slots",slots);out.addProperty("used_slots",slots.size());out.addProperty("random_slots",randomRequests.size());
        out.addProperty("explicit_slots",Math.min(CAPACITY,(int)requests.values().stream().map(Request::id).distinct().count()));
        out.addProperty("catalog_size",catalog.size());return out;}
    private void refreshMuted(){var active=new HashSet<String>();requests.values().forEach(r->active.add(r.id()));active.addAll(randomRequests.keySet());
        results.forEach((id,r)->{if(!active.contains(id)){r.addProperty("state","muted");r.addProperty("valid",false);r.addProperty("activation",0);r.add("weights",weights(null));}});}
    private static JsonObject weights(Request r){var out=new JsonObject();out.addProperty("existence",r==null?0:r.e());out.addProperty("closeness",r==null?0:r.c());out.addProperty("quantity",r==null?0:r.q());return out;}
    private static double number(JsonObject o,String k){return o.has(k)&&o.get(k).isJsonPrimitive()&&o.getAsJsonPrimitive(k).isNumber()?o.get(k).getAsDouble():0;}
    private static String position(JsonObject b){return b.get("x")+","+b.get("y")+","+b.get("z");}
    private static String digest(String value){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)),0,12).toUpperCase(Locale.ROOT);}catch(Exception e){throw new IllegalStateException(e);}}
}
