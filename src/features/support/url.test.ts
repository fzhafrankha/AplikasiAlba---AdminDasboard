import { describe, expect, it } from "vitest";

import { ROOM_A } from "./test-fixtures";
import { buildHref, parseParams } from "./url";

describe("support url params", () => {
  it("accepts a uuid room, the unanswered flag and a page; drops anything else", () => {
    expect(parseParams(new URLSearchParams(`room=${ROOM_A}&unanswered=true&page=2`))).toEqual({ room: ROOM_A, unanswered: true, page: 2 });
    expect(parseParams(new URLSearchParams("room=abc&unanswered=yes&page=-1"))).toEqual({ room: "", unanswered: false, page: 1 });
  });

  it("writes only non-default values and keeps the others", () => {
    const params = new URLSearchParams(`room=${ROOM_A}&page=3`);
    expect(buildHref("/support", params, { unanswered: true, page: 1 })).toBe(`/support?room=${ROOM_A}&unanswered=true`);
    expect(buildHref("/support", params, { room: "" })).toBe("/support?page=3");
  });
});
