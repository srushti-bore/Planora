# PLANORA — WP-8A

## Product Owner Acceptance & Closure Record

**Project:** Planora  
**Work Package:** `WP-8A` — Architecture, Auth & Deployment Specification Closure (`Phase 8`)  
**Acceptance Date:** 2026-12-21  
**Decision Authority:** Product Owner  
**Review Report:** [Planora_WP-8A_Review_Report.md](../reports/Planora_WP-8A_Review_Report.md)  
**Specification:** [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md)  
**Technical Verdict:** **PASS**  
**Formal PO Decision:** **WP-8A: ACCEPTED**

---

## 1. Authoritative Product Owner Decision

> **"Accept WP-8A. Authorize WP-8B implementation only. Keep WP-8C through WP-8F behind separate approval gates. Preserve D-041 fail-closed."**

---

## 2. Resolved WP-8A Specification Findings

| Finding      | Severity | Resolution                                                                                                                                                                                                                                               |
| ------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FIND-8A-01` | MEDIUM   | Specified `scrypt` (`N=16384, r=8, p=1, keylen=64`), 16-byte salt, `timingSafeEqual`, password length bounds (`8..128`), email normalization, and constant-time generic `401` login response in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L40-L43). |
| `FIND-8A-02` | MEDIUM   | Specified async `requireCurrentUserId(): Promise<string>` for Next.js 16 `cookies()` and prohibited `'local-user'` fallback in API routes in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L25-L26).                                                    |
| `FIND-8A-03` | LOW      | Documented `Origin`/`Host` CSRF defense-in-depth for `WP-8C` in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L50).                                                                                                                                     |
| `FIND-8A-04` | INFO     | Corrected status header in [AUTH_ARCHITECTURE.md](../AUTH_ARCHITECTURE.md#L3).                                                                                                                                                                           |

---

## 3. Authorization & Governance State

- **`WP-8A`:** **ACCEPTED** (`2026-12-21`)
- **`WP-8B` (Real Authentication & Two-User Isolation):** **AUTHORIZED TO IMPLEMENT**
- **`WP-8C` through `WP-8F`:** **LOCKED — BEHIND SEPARATE APPROVAL GATES**
- **`D-041`:** **OPEN & FAIL-CLOSED** (`VERIFIED_FREE_TIER_MODELS = []`; zero live/paid Gemini calls; ₹25 monthly cap intact)
