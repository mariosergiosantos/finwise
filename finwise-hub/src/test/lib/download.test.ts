import { afterEach, describe, expect, it, vi } from "vitest";
import { saveBlob } from "@/lib/download";

afterEach(() => vi.restoreAllMocks());

describe("saveBlob", () => {
  it("clica num link com o nome do arquivo e libera a URL do objeto", () => {
    const createObjectURL = vi.fn(() => "blob:fake-url");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      // No momento do clique o link precisa estar apontando para o blob, com o nome certo.
      expect(this.href).toBe("blob:fake-url");
      expect(this.download).toBe("extrato.csv");
    });
    const blob = new Blob(["a;b"], { type: "text/csv" });

    saveBlob(blob, "extrato.csv");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fake-url");
    expect(document.querySelector("a[download]")).toBeNull();
  });
});
