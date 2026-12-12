package com.wavy.conceptgrid;

import java.util.List;
import com.wavy.conceptgrid.GridWorld.Pose;

interface GridRun {
    void advance(int operations);
    boolean running();
    String state();
    String reason();
    int expanded();
    List<GridSimulation.Frame> frames();
    List<Pose> route();
    default void finish(){while(running())advance(100);}
}
