package com.snapout.guardian;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

public class SnapOutAccessibilityService extends AccessibilityService {
    public static volatile boolean isServiceConnected = false;
    public static volatile String currentPackageName = "";
    public static volatile String currentActivityClass = "";
    public static volatile String currentVisibleText = "";
    public static volatile long lastEventTimestampMs = 0L;
    public static volatile long sessionStartMs = 0L;

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        isServiceConnected = true;
        lastEventTimestampMs = System.currentTimeMillis();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) {
            return;
        }

        CharSequence pkg = event.getPackageName();
        if (pkg != null && pkg.length() > 0) {
            String pkgStr = pkg.toString();
            if (!pkgStr.equals(currentPackageName)) {
                currentPackageName = pkgStr;
                sessionStartMs = System.currentTimeMillis();
            }
        }

        CharSequence cls = event.getClassName();
        if (cls != null && cls.length() > 0) {
            currentActivityClass = cls.toString();
        }

        lastEventTimestampMs = System.currentTimeMillis();

        try {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            if (root != null) {
                StringBuilder sb = new StringBuilder();
                collectVisibleText(root, sb, 0);
                root.recycle();
                String extracted = sb.toString().trim();
                if (!extracted.isEmpty()) {
                    currentVisibleText = extracted.length() > 360
                            ? extracted.substring(0, 360)
                            : extracted;
                }
            }
        } catch (Exception ignored) {
            // Accessibility window can transiently detach during fast scrolling
        }
    }

    private void collectVisibleText(AccessibilityNodeInfo node, StringBuilder out, int depth) {
        if (node == null || depth > 8 || out.length() >= 360) {
            return;
        }
        CharSequence text = node.getText();
        if (text != null && text.length() > 1) {
            if (out.length() > 0) {
                out.append(" | ");
            }
            out.append(text);
        } else {
            CharSequence desc = node.getContentDescription();
            if (desc != null && desc.length() > 2) {
                if (out.length() > 0) {
                    out.append(" | ");
                }
                out.append(desc);
            }
        }
        int childCount = node.getChildCount();
        for (int i = 0; i < childCount && out.length() < 360; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectVisibleText(child, out, depth + 1);
                child.recycle();
            }
        }
    }

    @Override
    public void onInterrupt() {
        // Required override
    }

    @Override
    public void onDestroy() {
        isServiceConnected = false;
        super.onDestroy();
    }
}
