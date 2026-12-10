package com.dairydesk;

import java.util.Map;

public final class AuthContext {
    private static final ThreadLocal<Map<String,Object>> CURRENT = new ThreadLocal<>();

    private AuthContext() {}

    public static void set(Map<String,Object> principal) { CURRENT.set(principal); }
    public static void clear() { CURRENT.remove(); }
    public static Map<String,Object> principal() { return CURRENT.get(); }
    public static String role() {
        Map<String,Object> principal = principal();
        return principal == null ? "" : String.valueOf(principal.getOrDefault("role", ""));
    }
    public static String branchId() {
        Map<String,Object> principal = principal();
        return principal == null || principal.get("branchId") == null ? null : String.valueOf(principal.get("branchId"));
    }
    public static String userId() {
        Map<String,Object> principal = principal();
        return principal == null ? null : String.valueOf(principal.get("id"));
    }
}
