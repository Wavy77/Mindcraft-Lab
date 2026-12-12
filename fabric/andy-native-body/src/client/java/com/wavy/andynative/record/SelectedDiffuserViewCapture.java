package com.wavy.andynative.record;

import com.google.gson.JsonObject;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.Locale;
import javax.imageio.ImageIO;

/** A diagram of recorded ray observations, never an invented RGB camera capture. Writer-thread only. */
final class SelectedDiffuserViewCapture {
    static final int WIDTH=944,HEIGHT=1040,CELL_WIDTH=128,CELL_HEIGHT=104,GRID_X=24,GRID_Y=224;
    private SelectedDiffuserViewCapture() {}
    static JsonObject descriptor(Path journal,JsonObject selection) {
        String name=string(selection,"goal_concept","CONCEPT").replaceAll("[^A-Za-z0-9_]","_");
        String base=journal.getFileName().toString().replaceFirst("\\.jsonl$","")+"_selected_"+name+"_view";
        var result=new JsonObject();result.addProperty("format","7x7_ray_hit_grid");
        result.addProperty("hypothetical",true);result.addProperty("rgb_framebuffer_capture",false);
        result.addProperty("png",journal.resolveSibling(base+".png").toAbsolutePath().toString());
        result.addProperty("snapshot",journal.resolveSibling(base+".json").toAbsolutePath().toString());
        result.addProperty("state","pending");return result;
    }
    static JsonObject write(JsonObject capture,JsonObject descriptor) throws IOException {
        Path png=Path.of(descriptor.get("png").getAsString()),json=Path.of(descriptor.get("snapshot").getAsString());
        Files.createDirectories(png.getParent());
        Path temporaryImage=png.resolveSibling(png.getFileName()+".tmp"),temporaryJson=json.resolveSibling(json.getFileName()+".tmp");
        try {
            if(!ImageIO.write(render(capture),"png",temporaryImage.toFile())) throw new IOException("PNG writer unavailable");
            move(temporaryImage,png);
            var result=descriptor.deepCopy();result.addProperty("state","written");
            result.addProperty("width",WIDTH);result.addProperty("height",HEIGHT);
            var metadata=capture.deepCopy();metadata.add("artifact",result.deepCopy());
            Files.writeString(temporaryJson,metadata.toString()+"\n",StandardCharsets.UTF_8);
            move(temporaryJson,json);return result;
        } finally { Files.deleteIfExists(temporaryImage);Files.deleteIfExists(temporaryJson); }
    }
    private static void move(Path from,Path to) throws IOException {
        try { Files.move(from,to,StandardCopyOption.ATOMIC_MOVE); }
        catch(java.nio.file.AtomicMoveNotSupportedException unsupported) { Files.move(from,to); }
    }
    static BufferedImage render(JsonObject capture) {
        var selection=capture.getAsJsonObject("selection");var view=selection.getAsJsonObject("view");
        var image=new BufferedImage(WIDTH,HEIGHT,BufferedImage.TYPE_INT_RGB);var g=image.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING,RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(new Color(20,25,34));g.fillRect(0,0,WIDTH,HEIGHT);
            g.setFont(new Font(Font.SANS_SERIF,Font.BOLD,24));g.setColor(Color.WHITE);
            g.drawString((selection.has("inspection") ? "Frozen diffuser view: " : "Chosen diffuser view: ")+string(selection,"goal_concept","CONCEPT"),24,37);
            g.setFont(new Font(Font.MONOSPACED,Font.PLAIN,14));
            line(g,"Feet: "+coordinate(selection)+"    route #"+string(selection,"route_id","?")+"    sample #"+string(view,"sample_id","?"),64);
            line(g,"Yaw "+decimal(view,"yaw")+"   pitch "+decimal(view,"pitch")+"   FOV "+decimal(view,"vertical_fov")+"   aspect "+decimal(view,"aspect"),87);
            var attention=selection.has("selected_view")&&selection.getAsJsonObject("selected_view").has("attention")
                ?selection.getAsJsonObject("selected_view").getAsJsonObject("attention")
                :selection.has("diffuser")&&selection.getAsJsonObject("diffuser").has("attention")?selection.getAsJsonObject("diffuser").getAsJsonObject("attention"):null;
            line(g,(attention==null?"Activation "+decimal(selection,"activation"):"CLOSE "+decimal(attention,"CLOSE"))+" / threshold "+decimal(selection,"threshold")
                +"    coverage "+decimal(view,"coverage"),110);
            line(g,selection.has("inspection") ? "Status: "+string(selection,"decision","unknown")
                : "Selection: "+string(selection,"selection_policy","recorded qualifying position"),133);
            line(g,"Exact recorded 7x7 ray hits; material-colour diagram, not RGB pixels.",159);
            line(g,"Rows run top to bottom; columns run left to right in this viewing pose.",181);
            line(g,"Observed: "+string(view,"observed_at_ms","?")+" ms    virtual time: "+string(selection,"virtual_ms","?")+" ms",204);
            var hits=new HashMap<String,JsonObject>();
            for(var entry:view.getAsJsonArray("blocks")) { var hit=entry.getAsJsonObject();hits.put(coordinate(hit),hit); }
            var rays=view.getAsJsonArray("rays");
            for(int i=0;i<49;i++) {
                var ray=i<rays.size() ? rays.get(i).getAsJsonObject() : new JsonObject();
                var hit=ray.has("block") ? hits.get(coordinate(ray.getAsJsonObject("block"))) : null;
                String type=string(ray,"type","unavailable"),block=hit==null ? "" : string(hit,"block","unknown");
                int x=GRID_X+i%7*CELL_WIDTH,y=GRID_Y+i/7*CELL_HEIGHT;
                g.setColor(colour(type,block,hit));g.fillRect(x+1,y+1,CELL_WIDTH-2,CELL_HEIGHT-2);
                g.setColor(new Color(230,237,246));g.setFont(new Font(Font.MONOSPACED,Font.PLAIN,11));
                g.drawString("["+(i/7+1)+","+(i%7+1)+"]",x+8,y+17);
                g.setFont(new Font(Font.MONOSPACED,Font.BOLD,12));
                String label=hit!=null ? block.replaceFirst("^[^:]+:","") : type.equals("miss") ? "NO HIT" : "UNKNOWN";
                g.drawString(cut(label,15),x+8,y+39);
                if(label.length()>15)g.drawString(cut(label.substring(15),15),x+8,y+54);
                g.setFont(new Font(Font.MONOSPACED,Font.PLAIN,11));
                if(hit!=null) {
                    g.drawString(coordinate(hit),x+8,y+73);
                    String fluid=string(hit,"fluid","empty");
                    String detail=fluid.equals("empty") ? string(hit,"face","") : fluid.replaceFirst("^[^:]+:","");
                    g.drawString(decimal(hit,"distance")+"b  "+cut(detail,7),x+8,y+91);
                } else g.drawString(type.equals("miss") ? "within 32 blocks" : "not absence",x+8,y+75);
            }
            g.setFont(new Font(Font.SANS_SERIF,Font.PLAIN,14));
            line(g,"Colour indicates observed material/fluid; labels and coordinates are authoritative.",978);
            line(g,"Activation includes this branch's history. The JSON preserves the full chosen snapshot.",1002);
            line(g,"Hypothetical selection-time view; this image does not prove actual arrival.",1026);
        } finally { g.dispose(); }
        return image;
    }
    private static Color colour(String type,String block,JsonObject hit) {
        if(type.equals("unavailable")) return new Color(55,57,68);
        if(type.equals("miss")) return new Color(35,60,88);
        String fluid=hit==null ? "" : string(hit,"fluid","");
        if(fluid.contains("lava"))return new Color(151,58,18);
        if(fluid.contains("water"))return new Color(30,73,135);
        if(block.endsWith("leaves"))return new Color(38,94,50);
        if(block.matches(".*(?:_log|_wood|_stem|_hyphae)$"))return new Color(109,73,42);
        if(block.contains("grass")||block.contains("moss"))return new Color(65,94,47);
        if(block.contains("dirt")||block.contains("mud"))return new Color(97,72,56);
        if(block.contains("sand"))return new Color(112,103,70);
        return new Color(76,82,92);
    }
    private static String cut(String value,int n) { return value.substring(0,Math.min(n,value.length())); }
    private static void line(Graphics2D g,String text,int y) { g.setColor(new Color(215,224,236));g.drawString(text,24,y); }
    private static String coordinate(JsonObject p) { return string(p,"x","?")+","+string(p,"y","?")+","+string(p,"z","?"); }
    private static String string(JsonObject o,String key,String fallback) { return o.has(key)&&o.get(key).isJsonPrimitive() ? o.get(key).getAsString() : fallback; }
    private static String decimal(JsonObject o,String key) {
        return o.has(key)&&o.get(key).isJsonPrimitive()&&o.getAsJsonPrimitive(key).isNumber()
            ? String.format(Locale.ROOT,"%.3f",o.get(key).getAsDouble()) : "?";
    }
}
