import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Transcript } from "../../src/components/Transcript";
import { findMarks } from "../../src/lib/analysis";

describe("Transcript", () => {
  it("highlights fillers and hedges and keeps the full text", () => {
    const text = "Um, I think it went, like, well.";
    const { container } = render(<Transcript text={text} marks={findMarks(text)} />);
    expect(container.textContent).toBe(text);
    expect([...container.querySelectorAll("mark.filler")].map((m) => m.textContent)).toEqual(["Um", "like"]);
    expect([...container.querySelectorAll("mark.hedge")].map((m) => m.textContent)).toEqual(["I think"]);
  });

  it("explains an empty answer", () => {
    render(<Transcript text="" marks={[]} />);
    expect(screen.getByText(/No speech was picked up/)).toBeInTheDocument();
  });
});
