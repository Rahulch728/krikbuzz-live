const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

const { bucketOf, pointsFor } = require("../predictions");
const { wordFilter, normalize } = require("../moderation");
const { requireAuth, requireRole } = require("../auth");

// small helpers to fake an Express response
function fakeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

test("bucketOf puts runs in the right bucket", () => {
  assert.equal(bucketOf(0), "0-5");
  assert.equal(bucketOf(5), "0-5");
  assert.equal(bucketOf(6), "6-10");
  assert.equal(bucketOf(10), "6-10");
  assert.equal(bucketOf(11), "11+");
  assert.equal(bucketOf(24), "11+");
});

test("pointsFor gives 10 for an exact bucket", () => {
  assert.equal(pointsFor("0-5", "0-5"), 10);
  assert.equal(pointsFor("6-10", "6-10"), 10);
  assert.equal(pointsFor("11+", "11+"), 10);
});

test("pointsFor gives 3 for a neighbouring bucket", () => {
  assert.equal(pointsFor("0-5", "6-10"), 3);
  assert.equal(pointsFor("6-10", "0-5"), 3);
  assert.equal(pointsFor("6-10", "11+"), 3);
  assert.equal(pointsFor("11+", "6-10"), 3);
});

test("pointsFor gives 0 for buckets that are far apart", () => {
  assert.equal(pointsFor("0-5", "11+"), 0);
  assert.equal(pointsFor("11+", "0-5"), 0);
});

test("word filter blocks abuse, including disguised spellings", () => {
  assert.equal(wordFilter("you are a bitch"), true);
  assert.equal(wordFilter("sh1t game"), true);
  assert.equal(wordFilter("f.u.c.k this"), true);
  assert.equal(wordFilter("@sshole umpire"), true);
});

test("word filter lets normal cricket talk through", () => {
  assert.equal(wordFilter("What a six by Rohit!"), false);
  assert.equal(wordFilter("Great over, Bumrah is on fire"), false);
  assert.equal(wordFilter("classic cover drive"), false);
  assert.equal(wordFilter(""), false);
});

test("normalize turns leetspeak into letters", () => {
  assert.equal(normalize("SH1T"), "shit");
  assert.equal(normalize("h3llo"), "hello");
});

test("requireAuth rejects a request without a token", () => {
  const res = fakeRes();
  let called = false;
  requireAuth({ headers: {} }, res, () => (called = true));
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test("requireAuth rejects a broken token", () => {
  const res = fakeRes();
  let called = false;
  requireAuth({ headers: { authorization: "Bearer not-a-real-token" } }, res, () => (called = true));
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test("requireAuth accepts a valid token and sets req.user", () => {
  const token = jwt.sign({ id: 7, role: "fan" }, process.env.JWT_SECRET);
  const req = { headers: { authorization: "Bearer " + token } };
  const res = fakeRes();
  let called = false;
  requireAuth(req, res, () => (called = true));
  assert.equal(called, true);
  assert.equal(req.user.id, 7);
  assert.equal(req.user.role, "fan");
});

test("requireRole('admin') blocks a fan and lets an admin through", () => {
  const guard = requireRole("admin");

  const fanRes = fakeRes();
  let fanCalled = false;
  guard({ user: { role: "fan" } }, fanRes, () => (fanCalled = true));
  assert.equal(fanRes.statusCode, 403);
  assert.equal(fanCalled, false);

  const adminRes = fakeRes();
  let adminCalled = false;
  guard({ user: { role: "admin" } }, adminRes, () => (adminCalled = true));
  assert.equal(adminCalled, true);
});

test("requireRole blocks a request that has no user at all", () => {
  const res = fakeRes();
  let called = false;
  requireRole("admin")({}, res, () => (called = true));
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});