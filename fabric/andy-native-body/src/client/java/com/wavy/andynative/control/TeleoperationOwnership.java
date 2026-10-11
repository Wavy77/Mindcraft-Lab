package com.wavy.andynative.control;

/**
 * Arbitrates the two explicit human-control paths for the BODY client.
 * Local BODY control is allowed to preempt the remote operator because it can
 * only be requested from the focused BODY window. Remote acquisition never
 * displaces an active local session.
 */
public final class TeleoperationOwnership {
    public enum Owner {
        NONE,
        REMOTE_OPERATOR,
        LOCAL_BODY
    }

    private Owner owner = Owner.NONE;

    public synchronized Owner owner() {
        return owner;
    }

    public synchronized boolean acquireRemote() {
        if (owner == Owner.LOCAL_BODY) {
            return false;
        }
        owner = Owner.REMOTE_OPERATOR;
        return true;
    }

    public synchronized Owner acquireLocal() {
        Owner previous = owner;
        owner = Owner.LOCAL_BODY;
        return previous;
    }

    public synchronized boolean releaseRemote() {
        if (owner != Owner.REMOTE_OPERATOR) {
            return false;
        }
        owner = Owner.NONE;
        return true;
    }

    public synchronized boolean releaseLocal() {
        if (owner != Owner.LOCAL_BODY) {
            return false;
        }
        owner = Owner.NONE;
        return true;
    }

    public synchronized boolean isLocal() {
        return owner == Owner.LOCAL_BODY;
    }

    public synchronized boolean isRemote() {
        return owner == Owner.REMOTE_OPERATOR;
    }

    public synchronized boolean isActive() {
        return owner != Owner.NONE;
    }
}
