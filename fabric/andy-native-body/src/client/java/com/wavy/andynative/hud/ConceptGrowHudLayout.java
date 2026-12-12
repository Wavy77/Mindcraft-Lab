package com.wavy.andynative.hud;

/** Logical rows first, then fit the complete panel into the space beside the motor HUD. */
public record ConceptGrowHudLayout(int x,int y,int width,int height,float scale,int footerY,int legendY) {
    public static ConceptGrowHudLayout fit(int screenWidth,int screenHeight,int width,int footerY,int legendY,int height,boolean motorVisible) {
        int right=motorVisible?MotorStateHud.originX(screenWidth)-8:screenWidth-4;
        int space=Math.max(1,right-4);
        float scale=(float)Math.min(1,Math.min(space/(double)(width+6),Math.max(1,screenHeight*.60-6)/(height+6.0)));
        return new ConceptGrowHudLayout(Math.max(3,right-(int)Math.ceil((width+6)*scale)),6,width,height,scale,footerY,legendY);
    }
    public static ConceptGrowHudLayout standard(int screenWidth,int screenHeight,int concepts,boolean motorVisible) {
        int footer=50+Math.max(0,concepts)*11+5;
        return fit(screenWidth,screenHeight,252,footer,footer+14,footer+26,motorVisible);
    }
    public int bottom(){return y+(int)Math.ceil((height+3)*scale);}
    public int right(){return x+(int)Math.ceil((width+3)*scale);}
}
