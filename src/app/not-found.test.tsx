import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import NotFound from "./not-found";

describe("not-found page", () => {
  it("shows Indonesian copy and a link to /overview", () => {
    const html = renderToString(<NotFound />);
    expect(html).toContain("Halaman tidak ditemukan");
    expect(html).toMatch(/<a [^>]*href="\/overview"/);
  });
});
