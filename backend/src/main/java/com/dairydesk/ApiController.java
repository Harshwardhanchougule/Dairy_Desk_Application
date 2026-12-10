package com.dairydesk;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:5173")
public class ApiController {
    private final Map<String, JsonStore> stores = new HashMap<>();
    private final SessionRegistry sessions;

    public ApiController(SessionRegistry sessions) {
        this.sessions = sessions;
        stores.put("branches", new JsonStore("branches.json"));
        stores.put("users", new JsonStore("users.json"));
        stores.put("entries", new JsonStore("entries.json"));
    }

    private String role() { return AuthContext.role().toUpperCase(Locale.ROOT); }
    private boolean admin() { return role().equals("ADMIN"); }
    private boolean subAdmin() { return role().equals("SUB_ADMIN"); }
    private String branchId() { return AuthContext.branchId(); }

    private void requireAdmin() {
        if (!admin()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin access required");
    }

    private void requireBranchManager() {
        if (!admin() && !subAdmin())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Read-only accounts cannot mutate data");
        if (subAdmin() && branchId() == null)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Branch assignment required");
    }

    private Map<String,Object> publicAccount(Map<String,Object> account) {
        Map<String,Object> safe = new LinkedHashMap<>(account);
        safe.remove("password");
        if (safe.containsKey("branchId")) {
            Object branchId = safe.get("branchId");
            stores.get("branches").read().stream()
                    .filter(branch -> Objects.equals(branchId, branch.get("id")))
                    .findFirst().ifPresent(branch -> safe.put("branchName", branch.get("name")));
        }
        return safe;
    }

    private List<Map<String,Object>> publicAccounts(List<Map<String,Object>> accounts) {
        return accounts.stream().map(this::publicAccount).collect(Collectors.toList());
    }

    private Map<String,Object> findUser(String id) {
        return stores.get("users").read().stream()
                .filter(row -> id.equals(row.get("id")) && "USER".equals(row.get("role")))
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
    }

    private void normalizeUserTypes(Map<String,Object> account) {
        Object types = account.get("userTypes");
        if (types instanceof String value) {
            types = Arrays.stream(value.split(","))
                    .map(String::trim).filter(item -> !item.isEmpty()).distinct().toList();
        }
        if (types instanceof Collection<?> values) {
            Set<String> allowed = Set.of("MILK_SUPPLIER", "MILK_BUYER", "FEED_BUYER");
            List<String> normalized = values.stream().map(String::valueOf).distinct().toList();
            if (normalized.stream().anyMatch(type -> !allowed.contains(type)))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid userTypes value");
            account.put("userTypes", normalized);
        }
    }

    private void requireBranchExists(Object id) {
        boolean exists = id != null && stores.get("branches").read().stream()
                .anyMatch(row -> Objects.equals(id, row.get("id")));
        if (!exists) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid branchId is required");
    }

    private Map<String,Object> validateEntry(Map<String,Object> entry, String forcedBranch) {
        String branch = forcedBranch == null ? String.valueOf(entry.getOrDefault("branchId", "")) : forcedBranch;
        Map<String,Object> user = findUser(String.valueOf(entry.getOrDefault("userId", "")));
        if (!Objects.equals(user.get("branchId"), branch))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "User does not belong to this branch");
        String type = String.valueOf(entry.getOrDefault("transactionType", ""));
        String shift = String.valueOf(entry.getOrDefault("shift", ""));
        try {
            LocalDate.parse(String.valueOf(entry.getOrDefault("date", "")));
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid ISO date is required");
        }
        if (!Set.of("MILK_SUPPLIED", "MILK_PURCHASED", "CATTLE_FEED_BAG").contains(type))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid transactionType");
        if (type.equals("CATTLE_FEED_BAG")) {
            entry.put("shift", "N/A");
        } else if (!Set.of("MORNING", "EVENING").contains(shift)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Milk entries require MORNING or EVENING shift");
        }
        entry.put("branchId", branch);
        try {
            double quantity = Double.parseDouble(String.valueOf(entry.getOrDefault("quantity", 0)));
            double rate = Double.parseDouble(String.valueOf(entry.getOrDefault("rate", 0)));
            if (quantity <= 0 || rate < 0 || (type.equals("CATTLE_FEED_BAG") && quantity % 1 != 0))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quantity or rate is invalid");
            if (type.equals("MILK_SUPPLIED")) {
                double fat = Double.parseDouble(String.valueOf(entry.getOrDefault("fat", "")));
                double snf = Double.parseDouble(String.valueOf(entry.getOrDefault("snf", "")));
                if (fat <= 0 || fat > 15 || snf <= 0 || snf > 15)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid fat and SNF are required for supplied milk");
            }
            entry.put("totalAmount", quantity * rate);
        } catch (NumberFormatException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quantity and rate must be numeric");
        }
        return entry;
    }

    @PostMapping("/auth/login")
    public Map<String,Object> login(@RequestBody Map<String,Object> body) {
        String username = String.valueOf(body.getOrDefault("email", body.getOrDefault("username", "")));
        String password = String.valueOf(body.getOrDefault("password", ""));
        Map<String,Object> account = stores.get("users").read().stream()
                .filter(row -> username.equalsIgnoreCase(String.valueOf(row.getOrDefault("email", row.get("username"))))
                        || username.equalsIgnoreCase(String.valueOf(row.getOrDefault("username", ""))))
                .filter(row -> password.equals(row.get("password")) && "Active".equalsIgnoreCase(String.valueOf(row.getOrDefault("status", "Active"))))
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        Map<String,Object> identity = publicAccount(account);
        String accountRole = String.valueOf(identity.get("role")).toUpperCase(Locale.ROOT);
        if (!Set.of("ADMIN", "SUB_ADMIN", "USER").contains(accountRole))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account role is not supported");
        if (accountRole.equals("SUB_ADMIN") && identity.get("branchId") == null)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Sub-Admin account must be assigned to a branch");
        String token = sessions.create(identity);
        identity.put("token", token);
        return identity;
    }

    @GetMapping("/auth/me")
    public Map<String,Object> me() {
        return AuthContext.principal();
    }

    @PostMapping("/auth/logout")
    public Map<String,Object> logout(@RequestHeader("Authorization") String authorization) {
        sessions.revoke(authorization.substring("Bearer ".length()));
        return Map.of("loggedOut", true);
    }

    @GetMapping("/branches")
    public List<Map<String,Object>> branches() {
        if (admin()) return stores.get("branches").read();
        if (subAdmin()) return stores.get("branches").read().stream()
                .filter(row -> Objects.equals(branchId(), row.get("id"))).collect(Collectors.toList());
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Users cannot list branches");
    }

    @PostMapping("/branches")
    public Map<String,Object> createBranch(@RequestBody Map<String,Object> body) {
        requireAdmin();
        if (stores.get("branches").read().stream().anyMatch(row -> Objects.equals(body.get("name"), row.get("name"))))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Branch name already exists");
        return stores.get("branches").create(body, "BR_");
    }

    @PutMapping("/branches/{id}")
    public Map<String,Object> updateBranch(@PathVariable String id, @RequestBody Map<String,Object> body) {
        requireAdmin();
        return update("branches", id, body);
    }

    @DeleteMapping("/branches/{id}")
    public void deleteBranch(@PathVariable String id) {
        requireAdmin();
        delete("branches", id);
    }

    @GetMapping("/sub-admins")
    public List<Map<String,Object>> subAdmins() {
        requireAdmin();
        return publicAccounts(stores.get("users").read().stream()
                .filter(row -> "SUB_ADMIN".equals(row.get("role"))).collect(Collectors.toList()));
    }

    @PostMapping("/sub-admins")
    public Map<String,Object> createSubAdmin(@RequestBody Map<String,Object> body) {
        requireAdmin();
        String assignedBranch = String.valueOf(body.getOrDefault("branchId", ""));
        boolean exists = stores.get("branches").read().stream().anyMatch(row -> assignedBranch.equals(row.get("id")));
        if (!exists) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sub-Admin requires an existing branchId");
        body.put("role", "SUB_ADMIN");
        return publicAccount(stores.get("users").create(body, "ADM"));
    }

    @PutMapping("/sub-admins/{id}")
    public Map<String,Object> updateSubAdmin(@PathVariable String id, @RequestBody Map<String,Object> body) {
        requireAdmin();
        requireBranchExists(body.get("branchId"));
        Map<String,Object> existing = findById("users", id);
        if (!"SUB_ADMIN".equals(existing.get("role")))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        body.put("role", "SUB_ADMIN");
        return publicAccount(update("users", id, body));
    }

    @DeleteMapping("/sub-admins/{id}")
    public void deleteSubAdmin(@PathVariable String id) {
        requireAdmin();
        Map<String,Object> existing = findById("users", id);
        if (!"SUB_ADMIN".equals(existing.get("role")))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        delete("users", id);
    }

    @GetMapping("/users")
    public List<Map<String,Object>> users() {
        List<Map<String,Object>> rows = stores.get("users").read().stream()
                .filter(row -> "USER".equals(row.get("role"))).collect(Collectors.toList());
        if (admin()) return publicAccounts(rows);
        if (subAdmin()) return publicAccounts(rows.stream()
                .filter(row -> Objects.equals(branchId(), row.get("branchId"))).collect(Collectors.toList()));
        return rows.stream().filter(row -> Objects.equals(AuthContext.userId(), row.get("id")))
                .map(this::publicAccount).collect(Collectors.toList());
    }

    @PostMapping("/users")
    public Map<String,Object> createUser(@RequestBody Map<String,Object> body) {
        requireBranchManager();
        if (subAdmin()) body.put("branchId", branchId());
        requireBranchExists(body.get("branchId"));
        body.put("role", "USER");
        body.putIfAbsent("userTypes", List.of());
        normalizeUserTypes(body);
        return publicAccount(stores.get("users").create(body, "USR"));
    }

    @PutMapping("/users/{id}")
    public Map<String,Object> updateUser(@PathVariable String id, @RequestBody Map<String,Object> body) {
        requireBranchManager();
        Map<String,Object> existing = findUser(id);
        if (subAdmin() && !Objects.equals(branchId(), existing.get("branchId")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        body.put("role", "USER");
        if (subAdmin()) body.put("branchId", branchId());
        else requireBranchExists(body.getOrDefault("branchId", existing.get("branchId")));
        normalizeUserTypes(body);
        return publicAccount(update("users", id, body));
    }

    @DeleteMapping("/users/{id}")
    public void deleteUser(@PathVariable String id) {
        requireBranchManager();
        Map<String,Object> existing = findUser(id);
        if (subAdmin() && !Objects.equals(branchId(), existing.get("branchId")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        delete("users", id);
    }

    @GetMapping("/entries")
    public List<Map<String,Object>> entries() {
        List<Map<String,Object>> rows = stores.get("entries").read();
        if (admin()) return rows;
        if (subAdmin()) return rows.stream().filter(row -> Objects.equals(branchId(), row.get("branchId")))
                .collect(Collectors.toList());
        return rows.stream().filter(row -> Objects.equals(AuthContext.userId(), row.get("userId")))
                .collect(Collectors.toList());
    }

    @PostMapping("/entries")
    public Map<String,Object> createEntry(@RequestBody Map<String,Object> body) {
        requireBranchManager();
        validateEntry(body, subAdmin() ? branchId() : null);
        return stores.get("entries").create(body, "DE");
    }

    @PutMapping("/entries/{id}")
    public Map<String,Object> updateEntry(@PathVariable String id, @RequestBody Map<String,Object> body) {
        requireBranchManager();
        Map<String,Object> existing = findById("entries", id);
        if (subAdmin() && !Objects.equals(branchId(), existing.get("branchId")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        Map<String,Object> merged = new LinkedHashMap<>(existing);
        merged.putAll(body);
        validateEntry(merged, subAdmin() ? branchId() : null);
        return update("entries", id, merged);
    }

    @DeleteMapping("/entries/{id}")
    public void deleteEntry(@PathVariable String id) {
        requireBranchManager();
        Map<String,Object> existing = findById("entries", id);
        if (subAdmin() && !Objects.equals(branchId(), existing.get("branchId")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        delete("entries", id);
    }

    private Map<String,Object> findById(String collection, String id) {
        return stores.get(collection).read().stream().filter(row -> id.equals(row.get("id")))
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private Map<String,Object> update(String collection, String id, Map<String,Object> body) {
        JsonStore store = stores.get(collection);
        List<Map<String,Object>> rows = store.read();
        for (int i=0;i<rows.size();i++) if (id.equals(rows.get(i).get("id"))) {
            Map<String,Object> updated = new LinkedHashMap<>(rows.get(i));
            updated.putAll(body);
            updated.put("id", id);
            rows.set(i, updated);
            store.write(rows);
            return updated;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private void delete(String collection, String id) {
        JsonStore store = stores.get(collection);
        List<Map<String,Object>> rows = store.read();
        boolean removed = rows.removeIf(row -> id.equals(row.get("id")));
        if (!removed) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        store.write(rows);
    }
}
