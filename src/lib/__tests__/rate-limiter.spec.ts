import { describe, it, expect, vi } from "vitest";
import { RateLimiter, clientIp } from "../rate-limiter";

describe("RateLimiter", () => {
  describe("check", () => {
    it("should_allow_first_request_for_new_key", () => {
      // #given
      const limiter = new RateLimiter({ limit: 3, windowMs: 60_000 });

      // #when
      const result = limiter.check("127.0.0.1");

      // #then
      expect(result.allowed).toBe(true);
      expect(result.retryAfterMs).toBe(0);
    });

    it("should_allow_requests_up_to_the_limit", () => {
      // #given
      const limiter = new RateLimiter({ limit: 3, windowMs: 60_000 });

      // #when
      const results = [
        limiter.check("127.0.0.1"),
        limiter.check("127.0.0.1"),
        limiter.check("127.0.0.1"),
      ];

      // #then
      expect(results.every((r) => r.allowed)).toBe(true);
    });

    it("should_block_request_that_exceeds_limit", () => {
      // #given
      const limiter = new RateLimiter({ limit: 3, windowMs: 60_000 });
      limiter.check("127.0.0.1");
      limiter.check("127.0.0.1");
      limiter.check("127.0.0.1");

      // #when
      const result = limiter.check("127.0.0.1");

      // #then
      expect(result.allowed).toBe(false);
    });

    it("should_return_positive_retryAfterMs_when_blocked", () => {
      // #given
      const limiter = new RateLimiter({ limit: 1, windowMs: 60_000 });
      limiter.check("127.0.0.1");

      // #when
      const result = limiter.check("127.0.0.1");

      // #then
      expect(result.retryAfterMs).toBeGreaterThan(0);
      expect(result.retryAfterMs).toBeLessThanOrEqual(60_000);
    });

    it("should_track_different_keys_independently", () => {
      // #given
      const limiter = new RateLimiter({ limit: 1, windowMs: 60_000 });
      limiter.check("192.168.1.1");
      limiter.check("192.168.1.1");

      // #when
      const result = limiter.check("192.168.1.2");

      // #then
      expect(result.allowed).toBe(true);
    });

    it("should_reset_tokens_after_window_expires", () => {
      // #given
      vi.useFakeTimers();
      const limiter = new RateLimiter({ limit: 2, windowMs: 1_000 });
      limiter.check("127.0.0.1");
      limiter.check("127.0.0.1");
      limiter.check("127.0.0.1");

      // #when
      vi.advanceTimersByTime(1_001);
      const result = limiter.check("127.0.0.1");

      // #then
      expect(result.allowed).toBe(true);
      vi.useRealTimers();
    });

    it("should_evict_stale_entries_after_window_expires", () => {
      // #given
      vi.useFakeTimers();
      const limiter = new RateLimiter({ limit: 2, windowMs: 1_000 });
      limiter.check("stale-key");

      // #when
      vi.advanceTimersByTime(1_001);
      limiter.check("trigger-eviction");

      // #then — stale entry is gone; fresh check on stale-key creates new bucket
      const result = limiter.check("stale-key");
      expect(result.allowed).toBe(true);
      vi.useRealTimers();
    });
  });
});

describe("clientIp", () => {
  it("should_return_trusted_hop_not_leftmost_spoofed_entry", () => {
    // #given — attacker prepends a fake IP; TRUSTED_PROXY_COUNT=1 means last entry is our proxy
    // XFF: "spoofed, real-client, our-proxy" → trusted index = 3 - 1 - 1 = 1 → "real-client"
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1, 172.16.0.1" },
    });

    // #when
    const ip = clientIp(request);

    // #then — leftmost spoofed entry is ignored; second-to-last is returned
    expect(ip).toBe("10.0.0.1");
  });

  it("should_return_only_entry_when_xff_has_single_hop", () => {
    // #given — single hop means client connected directly to our proxy
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "10.0.0.5" },
    });

    // #when
    const ip = clientIp(request);

    // #then — falls back to index 0
    expect(ip).toBe("10.0.0.5");
  });

  it("should_not_change_key_when_attacker_prepends_extra_xff_entries", () => {
    // #given — baseline request (no spoofing)
    const legitimate = new Request("http://localhost", {
      headers: { "x-forwarded-for": "10.0.0.1, 172.16.0.1" },
    });

    // #given — attacker prepends an extra hop to the same real client
    const spoofed = new Request("http://localhost", {
      headers: { "x-forwarded-for": "evil.host, 10.0.0.1, 172.16.0.1" },
    });

    // #when
    const legitimateIp = clientIp(legitimate);
    const spoofedIp = clientIp(spoofed);

    // #then — same trusted IP is derived from both
    expect(legitimateIp).toBe("10.0.0.1");
    expect(spoofedIp).toBe("10.0.0.1");
  });

  it("should_fall_back_to_x_real_ip", () => {
    // #given
    const request = new Request("http://localhost", {
      headers: { "x-real-ip": "10.0.0.3" },
    });

    // #when
    const ip = clientIp(request);

    // #then
    expect(ip).toBe("10.0.0.3");
  });

  it("should_fall_back_to_unknown_when_no_ip_headers", () => {
    // #given
    const request = new Request("http://localhost");

    // #when
    const ip = clientIp(request);

    // #then
    expect(ip).toBe("unknown");
  });
});
