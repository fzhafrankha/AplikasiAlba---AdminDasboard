// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Money } from "./money";

afterEach(cleanup);

describe("<Money>", () => {
  it("renders IDR with Rp, thousands separators and no decimals", () => {
    render(<Money amount="1500000" currency="IDR" />);
    expect(screen.getByText("Rp 1.500.000")).toBeTruthy();
  });
  it("renders other currencies with the code and two decimals", () => {
    render(<Money amount="12.5" currency="USD" />);
    expect(screen.getByText("USD 12,50")).toBeTruthy();
  });
});
