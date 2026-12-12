package com.wavy.andynative.diffuser;

import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Direction.Axis;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.util.shape.VoxelShapes;

/** Player motion against collision shapes and predicted edits, without a live entity. */
final class GhostPhysics {
    record Body(double width, double height, double eyeHeight, double speed,
                double jumpStrength, double gravity, double stepHeight) {}
    record State(Vec3d feet, Vec3d velocity, float yaw, boolean grounded, double fallDistance) {}
    record Input(float yaw, boolean forward, boolean sprint, boolean jump, boolean sneak,
                 boolean backward, double swimVertical) {
        Input(float yaw, boolean forward, boolean sprint, boolean jump) {
            this(yaw, forward, sprint, jump, false, false, 0);
        }
    }
    record Cell(VoxelShape shape, double slipperiness, double jumpMultiplier, double velocityMultiplier,
                boolean safe, int breakTicks, boolean replaceable, boolean water, boolean dropsScaffold) {
        Cell(VoxelShape shape, double slipperiness, double jumpMultiplier, double velocityMultiplier,
             boolean safe, int breakTicks, boolean replaceable) {
            this(shape, slipperiness, jumpMultiplier, velocityMultiplier, safe, breakTicks, replaceable, false, false);
        }
    }
    interface Terrain {
        Cell cell(BlockPos pos);
    }
    record Contact(BlockPos pos, VoxelShape shape) {}
    record Step(State state, List<Contact> contacts, boolean unsafe) {}

    static final Cell AIR = new Cell(VoxelShapes.empty(), .6, 1, 1, true, 0, true);
    static final Cell SUPPORT = new Cell(VoxelShapes.fullCube(), .6, 1, 1, true, -1, false);
    private static final double EPSILON = 1e-7;

    private final Terrain terrain;
    final Body body;

    GhostPhysics(Terrain terrain, Body body) {
        this.terrain = terrain;
        this.body = body;
    }

    Cell cell(BlockPos pos, Map<BlockPos, Cell> edits) {
        Cell edit = edits.get(pos);
        return edit == null ? terrain.cell(pos) : edit;
    }

    Box box(Vec3d feet) {
        double half = body.width() / 2;
        return new Box(feet.x - half, feet.y, feet.z - half, feet.x + half, feet.y + body.height(), feet.z + half);
    }

    boolean usable(Vec3d feet, Map<BlockPos, Cell> edits) {
        return clear(box(feet), edits) && !clear(box(feet).offset(0, -.025, 0), edits);
    }

    double levelRunway(Vec3d feet, Vec3d direction, double distance, Map<BlockPos, Cell> edits) {
        double cleared = 0;
        int samples = Math.max(1, (int) Math.ceil(distance / .3));
        for (int i = 1; i <= samples; i++) {
            double next = i * distance / samples;
            Vec3d point = feet.add(direction.multiply(next));
            if (inWater(point, edits) || !clear(box(point), edits)
                || Math.abs(floorHeight(point, .05, .18, edits) - feet.y) > .1) break;
            cleared = next;
        }
        return cleared;
    }

    boolean sprintJumpRunway(Vec3d feet, Vec3d heading, double distance, Map<BlockPos, Cell> edits) {
        if (levelRunway(feet, heading, distance, edits) < distance - .01) return false;
        for (double along = 0; along <= distance; along += .3) {
            var pose = feet.add(heading.multiply(along));
            if (!clear(box(pose).stretch(0, 1.3, 0), edits)) return false;
        }
        return true;
    }

    Vec3d supportedAhead(Vec3d start, Vec3d direction, double distance, Map<BlockPos, Cell> edits) {
        Vec3d previous = start;
        for (double along = .3; along <= distance + EPSILON; along += .3) {
            Vec3d feet = start.add(direction.multiply(along));
            feet = new Vec3d(feet.x, previous.y, feet.z);
            double floor = floorHeight(feet, body.stepHeight(), 3.001, edits);
            if (!Double.isFinite(floor) || inWater(new Vec3d(feet.x, floor, feet.z), edits)) break;
            previous = new Vec3d(feet.x, floor, feet.z);
        }
        return previous;
    }

    double floorHeight(Vec3d feet, double rise, double drop, Map<BlockPos, Cell> edits) {
        Box footprint = box(feet).contract(EPSILON, 0, EPSILON);
        Box column = new Box(footprint.minX, feet.y - drop, footprint.minZ,
            footprint.maxX, feet.y + rise, footprint.maxZ);
        double best = Double.NEGATIVE_INFINITY;
        for (BlockPos pos : cells(column)) {
            Cell block = cell(pos, edits);
            if (!block.safe()) continue;
            for (Box local : block.shape().getBoundingBoxes()) {
                Box shape = local.offset(pos);
                double y = shape.maxY;
                if (y <= best || y > column.maxY + EPSILON || y < column.minY - EPSILON
                    || shape.maxX <= column.minX || shape.minX >= column.maxX
                    || shape.maxZ <= column.minZ || shape.minZ >= column.maxZ) continue;
                if (clear(box(new Vec3d(feet.x, y, feet.z)), edits)) best = y;
            }
        }
        return best;
    }

    boolean clear(Box box, Map<BlockPos, Cell> edits) {
        for (BlockPos pos : cells(box)) {
            Cell cell = cell(pos, edits);
            if (!cell.safe() && new Box(pos).intersects(box)) return false;
            if (intersects(box.contract(EPSILON), cell.shape().offset(pos.getX(), pos.getY(), pos.getZ()))) return false;
        }
        return true;
    }

    boolean inWater(Vec3d feet, Map<BlockPos, Cell> edits) {
        return cell(BlockPos.ofFloored(feet.add(0, .15, 0)), edits).water();
    }

    boolean shaftAligned(Vec3d feet, BlockPos column) {
        return com.wavy.andynative.motor.AlignFunction.centered(box(feet), column);
    }

    boolean centered(Vec3d feet, double margin) {
        Vec3d center = Vec3d.ofBottomCenter(BlockPos.ofFloored(feet));
        return Math.abs(feet.x - center.x) <= margin && Math.abs(feet.z - center.z) <= margin;
    }

    List<BlockPos> obstructions(Box probe, Map<BlockPos, Cell> edits) {
        var result = new java.util.ArrayList<BlockPos>();
        for (BlockPos pos : cells(probe)) {
            var cell = cell(pos, edits);
            if (!cell.safe() && new Box(pos).intersects(probe)
                || intersects(probe.contract(EPSILON), cell.shape().offset(pos.getX(), pos.getY(), pos.getZ()))) {
                result.add(pos.toImmutable());
            }
        }
        return List.copyOf(result);
    }

    boolean placeAgainst(BlockPos target, BlockPos support, Vec3d feet, Map<BlockPos, Cell> edits) {
        var targetCell = cell(target, edits);
        if (!targetCell.safe() || targetCell.water() || !targetCell.replaceable()
            || new Box(target).intersects(box(feet).contract(EPSILON))
            || cell(support, edits).shape().isEmpty()) return false;
        return canReach(feet.add(0, body.eyeHeight(), 0), support, edits);
    }

    boolean canReach(Vec3d eye, BlockPos target, Map<BlockPos, Cell> edits) {
        for (Box local : cell(target, edits).shape().getBoundingBoxes()) {
            Vec3d aim = local.offset(target).getCenter();
            if (eye.squaredDistanceTo(aim) > 4 * 4) continue;
            boolean obscured = false;
            for (BlockPos pos : cells(new Box(eye, aim))) {
                if (pos.equals(target)) continue;
                Cell other = cell(pos, edits);
                if (!other.safe() && new Box(pos).raycast(eye, aim).isPresent()) {
                    obscured = true;
                    break;
                }
                if (other.shape().raycast(eye, aim, pos) != null) {
                    obscured = true;
                    break;
                }
            }
            if (!obscured) return true;
        }
        return false;
    }

    Step tick(State state, Input input, Map<BlockPos, Cell> edits) {
        Vec3d feet = state.feet();
        Box box = box(feet);
        Cell floor = cell(BlockPos.ofFloored(feet.add(0, -.500001, 0)), edits);
        Cell footing = cell(BlockPos.ofFloored(feet.add(0, -.00001, 0)), edits);
        Cell atFeet = cell(BlockPos.ofFloored(feet), edits);
        double slipperiness = state.grounded() ? floor.slipperiness() : 1;
        boolean water = inWater(feet, edits);
        double drag = water ? .8 : slipperiness * .91;
        double speed = state.grounded() ? body.speed() * (input.sprint() ? 1.3 : 1)
            * .21600002 / Math.pow(slipperiness, 3) : input.sprint() ? .026 : .02;
        if (water) speed = .02;
        if (input.sneak()) speed *= .30;
        double angle = Math.toRadians(input.yaw());
        Vec3d forward = new Vec3d(-Math.sin(angle), 0, Math.cos(angle));
        Vec3d wanted = state.velocity();
        if (!water && state.grounded() && input.jump()) {
            double jumpMultiplier = atFeet.jumpMultiplier() == 1 ? footing.jumpMultiplier() : atFeet.jumpMultiplier();
            wanted = new Vec3d(wanted.x, Math.max(wanted.y, body.jumpStrength() * jumpMultiplier), wanted.z);
            if (input.sprint()) wanted = wanted.add(forward.multiply(.2));
        }
        if (input.forward() || input.backward())
            wanted = wanted.add(forward.multiply(speed * (input.backward() ? -.98 : .98)));
        if (water) wanted = wanted.add(0, Math.clamp(input.swimVertical(), -1, 1) * .04, 0);
        if (input.sneak() && state.grounded() && !usable(feet.add(wanted.x, 0, wanted.z), edits)
            && clear(box(feet.add(wanted.x, 0, wanted.z)), edits)) {
            wanted = new Vec3d(0, wanted.y, 0);
        }
        var collisions = new java.util.ArrayList<Contact>();
        // Include neighboring cells for collision shapes that extend above their block, e.g. fences.
        Box sweep = box.stretch(wanted).stretch(0, body.stepHeight(), 0).expand(EPSILON);
        for (BlockPos pos : cells(sweep)) {
            Cell cell = cell(pos, edits);
            if (!cell.safe()) {
                if (new Box(pos).intersects(box.stretch(wanted))) return new Step(state, List.of(), true);
                continue;
            }
            if (!cell.shape().isEmpty()) collisions.add(new Contact(pos.toImmutable(), cell.shape().offset(pos.getX(), pos.getY(), pos.getZ())));
        }
        var shapes = collisions.stream().map(Contact::shape).toList();
        Vec3d movement = clip(box, wanted, shapes);
        boolean hitSide = clipped(wanted.x, movement.x) || clipped(wanted.z, movement.z);
        if (hitSide && !input.jump() && (state.grounded() || wanted.y < 0 && clipped(wanted.y, movement.y))) {
            double up = VoxelShapes.calculateMaxOffset(Axis.Y, box, shapes, body.stepHeight());
            Vec3d raised = clip(box.offset(0, up, 0), new Vec3d(wanted.x, 0, wanted.z), shapes);
            double down = VoxelShapes.calculateMaxOffset(Axis.Y, box.offset(raised.x, up, raised.z), shapes, wanted.y - up);
            if (raised.horizontalLengthSquared() > movement.horizontalLengthSquared()) {
                movement = new Vec3d(raised.x, up + down, raised.z);
                hitSide = clipped(wanted.x, movement.x) || clipped(wanted.z, movement.z);
            }
        }
        Vec3d nextFeet = feet.add(movement);
        Box nextBox = box.offset(movement);
        double support = VoxelShapes.calculateMaxOffset(Axis.Y, nextBox, shapes, -.0001);
        boolean grounded = wanted.y <= 0 && (clipped(wanted.y, movement.y) || support > -.000099);
        boolean waterArrival = inWater(nextFeet, edits);
        double fall = waterArrival ? 0 : state.fallDistance() + Math.max(0, -movement.y);
        Cell nextBlock = cell(BlockPos.ofFloored(nextFeet), edits);
        Cell nextFloor = cell(BlockPos.ofFloored(nextFeet.add(0, -.500001, 0)), edits);
        double slowdown = nextBlock.velocityMultiplier() == 1 ? nextFloor.velocityMultiplier() : nextBlock.velocityMultiplier();
        Vec3d velocity = new Vec3d(clipped(wanted.x, movement.x) ? 0 : wanted.x * drag * slowdown,
            waterArrival ? (clipped(wanted.y, movement.y) ? 0 : wanted.y * .8) - .005
                : ((clipped(wanted.y, movement.y) || grounded ? 0 : wanted.y) - body.gravity()) * .98,
            clipped(wanted.z, movement.z) ? 0 : wanted.z * drag * slowdown);
        State next = new State(nextFeet, velocity, input.yaw(), grounded, grounded ? 0 : fall);
        Box nextHorizontal = nextBox.stretch(wanted.x - movement.x, 0, wanted.z - movement.z);
        List<Contact> contacts = hitSide ? collisions.stream()
            .filter(c -> intersects(nextHorizontal, c.shape())).toList() : List.of();
        return new Step(next, contacts, fall > 3.05 || !clear(nextBox, edits));
    }

    private static Iterable<BlockPos> cells(Box box) {
        return BlockPos.iterate(BlockPos.ofFloored(box.minX, box.minY - 1, box.minZ),
            BlockPos.ofFloored(box.maxX, box.maxY, box.maxZ));
    }

    private static boolean intersects(Box box, VoxelShape shape) {
        return shape.getBoundingBoxes().stream().anyMatch(b -> b.intersects(box));
    }

    private static boolean clipped(double wanted, double actual) {
        return Math.abs(wanted - actual) > EPSILON;
    }

    private static Vec3d clip(Box box, Vec3d move, List<VoxelShape> shapes) {
        Vec3d clipped = Vec3d.ZERO;
        for (Axis axis : Direction.getCollisionOrder(move)) {
            double distance = move.getComponentAlongAxis(axis);
            if (distance == 0) continue;
            double offset = VoxelShapes.calculateMaxOffset(axis, box.offset(clipped), shapes, distance);
            clipped = clipped.withAxis(axis, offset);
        }
        return clipped;
    }
}
