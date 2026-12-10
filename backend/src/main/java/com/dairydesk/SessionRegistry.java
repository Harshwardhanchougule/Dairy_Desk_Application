package com.dairydesk;

import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class SessionRegistry {
    private record Session(Map<String,Object> principal, Instant expiresAt) {}
    private final Map<String,Session> sessions = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    public String create(Map<String,Object> principal) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        sessions.put(token, new Session(Collections.unmodifiableMap(new LinkedHashMap<>(principal)), Instant.now().plusSeconds(43200)));
        return token;
    }

    public Map<String,Object> resolve(String token) {
        Session session = sessions.get(token);
        if (session == null) return null;
        if (session.expiresAt().isBefore(Instant.now())) {
            sessions.remove(token);
            return null;
        }
        return session.principal();
    }

    public void revoke(String token) {
        sessions.remove(token);
    }
}
