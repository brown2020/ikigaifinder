import { expect, it } from "vitest";
import { useAuthStore } from "./useAuthStore";

it("keeps admin menu visibility scoped to the verified account", () => {
  const { setAuthDetails, setSessionAdmin, clearAuthDetails } = useAuthStore.getState();
  setAuthDetails({ uid: "reviewer" });
  expect(useAuthStore.getState().isAdmin).toBe(false);
  setSessionAdmin("reviewer", true);
  setAuthDetails({ authReady: true });
  expect(useAuthStore.getState().isAdmin).toBe(true);

  setAuthDetails({ uid: "member" });
  setSessionAdmin("reviewer", true);
  expect(useAuthStore.getState().isAdmin).toBe(false);

  setAuthDetails({ uid: "reviewer" });
  setSessionAdmin("reviewer", true);
  clearAuthDetails();
  setSessionAdmin("reviewer", true);
  expect(useAuthStore.getState().isAdmin).toBe(false);
});
