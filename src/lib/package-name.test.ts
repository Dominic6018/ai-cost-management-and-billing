import { describe, expect, it } from "vitest";
import packageJson from "../../package.json";
import packageLock from "../../package-lock.json";
import { PRODUCT_NAME } from "./product";

describe("the package name", () => {
  it("is the product's name, in package.json and the lockfile", () => {
    expect(packageJson.name).toBe(PRODUCT_NAME.toLowerCase());
    expect(packageLock.name).toBe(packageJson.name);
    expect(packageLock.packages[""].name).toBe(packageJson.name);
  });
});
