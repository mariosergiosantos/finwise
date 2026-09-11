import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NavLink } from "@/components/NavLink";

describe("NavLink", () => {
  it("applies the active class on the matching route", () => {
    render(
      <MemoryRouter initialEntries={["/transactions"]}>
        <NavLink
          to="/transactions"
          className="base-link"
          activeClassName="active-link"
        >
          Transactions
        </NavLink>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Transactions" })).toHaveClass("base-link", "active-link");
  });

  it("keeps only the base class on other routes", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <NavLink
          to="/transactions"
          className="base-link"
          activeClassName="active-link"
        >
          Transactions
        </NavLink>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Transactions" })).toHaveClass("base-link");
    expect(screen.getByRole("link", { name: "Transactions" })).not.toHaveClass("active-link");
  });
});
