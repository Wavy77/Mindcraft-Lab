package com.wavy.conceptgrid;

import java.util.ArrayList;
import java.util.List;

/** 15x15 density field. Only this adapter knows where Gaussian objects are. */
public final class GridWorld {
    public static final int SIZE = 15, RAYS = 15;
    public static final double FOV = Math.PI / 2, RANGE = 15, STEP = .125;
    public record Pose(int x, int y, int heading) {
        public Pose { heading = Math.floorMod(heading, 4); }
        public Pose turn(int direction) { return new Pose(x, y, heading + direction); }
        public Pose forward() { return new Pose(x + new int[]{1,0,-1,0}[heading], y + new int[]{0,1,0,-1}[heading], heading); }
    }
    public record Blob(double x, double y, double sigma, double amplitude) {
        public Blob {
            if (!Double.isFinite(x) || !Double.isFinite(y) || !Double.isFinite(sigma) || !Double.isFinite(amplitude)
                    || x < 0 || x >= SIZE || y < 0 || y >= SIZE || sigma < .3 || sigma > 3 || amplitude < 0 || amplitude > 1)
                throw new IllegalArgumentException("Blob requires in-board coordinates, sigma 0.3..3, amplitude 0..1");
        }
        double density(double px, double py) {
            double square = (px-x)*(px-x) + (py-y)*(py-y);
            return square > 9*sigma*sigma ? 0 : amplitude * Math.exp(-square/(2*sigma*sigma));
        }
    }
    public record Ray(double value, double endX, double endY) {}
    /** Bounds describe sampled evidence, not hidden object identity or a target coordinate. */
    public record Bounds(double minX, double minY, double maxX, double maxY) {
        public boolean overlaps(Bounds other) {
            return other != null && minX <= other.maxX+3 && maxX+3 >= other.minX
                && minY <= other.maxY+3 && maxY+3 >= other.minY;
        }
    }
    public record Observation(List<Ray> rays, double activation, double coverage, Bounds evidence) {
        public Observation { rays = List.copyOf(rays); }
        public boolean current() { return evidence != null; }
    }
    private final boolean[][] walls = new boolean[SIZE][SIZE];
    private final List<Blob> blobs = new ArrayList<>();
    public GridWorld copy() {
        var copy = new GridWorld();
        for (int y=0; y<SIZE; y++) System.arraycopy(walls[y], 0, copy.walls[y], 0, SIZE);
        copy.blobs.addAll(blobs);
        return copy;
    }
    public List<Blob> blobs() { return List.copyOf(blobs); }
    public void add(Blob blob) { blobs.add(blob); }
    public void clearBlobs() { blobs.clear(); }
    public boolean inside(int x,int y) { return x>=0 && y>=0 && x<SIZE && y<SIZE; }
    public boolean wall(int x,int y) { return inside(x,y) && walls[y][x]; }
    public boolean traversable(Pose pose) { return inside(pose.x(),pose.y()) && !wall(pose.x(),pose.y()); }
    public void wall(int x,int y,boolean value) {
        if (!inside(x,y)) throw new IllegalArgumentException("Wall outside board");
        walls[y][x]=value;
    }
    public double density(double x,double y) {
        double value=0;
        for(var blob:blobs) value=Math.max(value,blob.density(x,y));
        return value;
    }
    /** Exact grid traversal for occlusion, including walls touched at a diagonal corner. */
    private double visibleDistance(double ox,double oy,double dx,double dy) {
        int x=(int)Math.floor(ox),y=(int)Math.floor(oy);
        int sx=dx>=0?1:-1,sy=dy>=0?1:-1;
        double deltaX=Math.abs(dx)<1e-12?Double.POSITIVE_INFINITY:Math.abs(1/dx);
        double deltaY=Math.abs(dy)<1e-12?Double.POSITIVE_INFINITY:Math.abs(1/dy);
        double nextX=Double.isInfinite(deltaX)?deltaX:((dx>=0?x+1:x)-ox)/dx;
        double nextY=Double.isInfinite(deltaY)?deltaY:((dy>=0?y+1:y)-oy)/dy;
        while(true) {
            double distance=Math.min(nextX,nextY);
            if(distance>RANGE)return RANGE;
            if(Math.abs(nextX-nextY)<1e-9) {
                if(!inside(x+sx,y)||wall(x+sx,y)||!inside(x,y+sy)||wall(x,y+sy))return distance;
                x+=sx;y+=sy;nextX+=deltaX;nextY+=deltaY;
            } else if(nextX<nextY){x+=sx;nextX+=deltaX;}
            else{y+=sy;nextY+=deltaY;}
            if(!inside(x,y)||wall(x,y))return distance;
        }
    }
    public Observation observe(Pose pose) {
        if(!traversable(pose)) throw new IllegalArgumentException("Agent must occupy an open cell");
        var rays=new ArrayList<Ray>(); double sum=0;
        double minX=Double.POSITIVE_INFINITY,minY=minX,maxX=Double.NEGATIVE_INFINITY,maxY=maxX;
        for(int i=0;i<RAYS;i++) {
            double angle=pose.heading()*Math.PI/2-FOV/2+FOV*i/(RAYS-1);
            double dx=Math.cos(angle),dy=Math.sin(angle),best=0,bestX=0,bestY=0;
            double limit=visibleDistance(pose.x()+.5,pose.y()+.5,dx,dy);
            double endX=pose.x()+.5+dx*limit,endY=pose.y()+.5+dy*limit;
            // Density quadrature is bounded to 121 samples/ray; occlusion uses exact cell traversal.
            for(double distance=0;distance<limit-1e-9;distance+=STEP) {
                double px=pose.x()+.5+dx*distance,py=pose.y()+.5+dy*distance;
                int x=(int)Math.floor(px),y=(int)Math.floor(py);
                if(!inside(x,y)||wall(x,y)) break;
                // Signal depends on sampled visible density and optical range, not distance to a blob center.
                double value=density(px,py)/(1+distance*distance/16);
                if(value>best){best=value;bestX=px;bestY=py;}
            }
            if(best<.002)best=0;
            if(best>0){minX=Math.min(minX,bestX);maxX=Math.max(maxX,bestX);minY=Math.min(minY,bestY);maxY=Math.max(maxY,bestY);}
            rays.add(new Ray(best,endX,endY));sum+=best;
        }
        // Vision remains a vector. TREE is exactly one scalar: the mean visible ray response.
        return new Observation(rays,sum/RAYS,1,minX==Double.POSITIVE_INFINITY?null:new Bounds(minX,minY,maxX,maxY));
    }
}
