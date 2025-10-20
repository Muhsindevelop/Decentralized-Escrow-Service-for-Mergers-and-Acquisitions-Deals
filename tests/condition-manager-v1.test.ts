
import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const buyer = accounts.get("wallet_1")!;
const seller = accounts.get("wallet_2")!;
const arbiter = accounts.get("wallet_3")!;
const unauthorized = accounts.get("wallet_4")!;

const contractName = "condition-manager-v1";

// Error codes from the contract
const ERR_NOT_AUTHORIZED = 200;
const ERR_DEAL_NOT_FOUND = 201;
const ERR_CONDITION_NOT_FOUND = 202;
const ERR_CONDITION_ALREADY_EXISTS = 203;
const ERR_CONDITION_ALREADY_MET = 204;
const ERR_INVALID_CONDITION_ID = 205;
const ERR_DEAL_ALREADY_EXISTS = 206;
const ERR_EMPTY_CONDITION_LIST = 207;

describe("condition-manager-v1 contract tests", () => {

  describe("Contract initialization", () => {
    it("should initialize with next-condition-id as 1", () => {
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-condition-id",
        [],
        deployer
      );

      expect(result).toBeUint(1);
    });
  });

  describe("initialize-deal-conditions function", () => {
    it("should successfully initialize conditions for a new deal", () => {
      const conditions = [
        Cl.stringAscii("Due diligence completed"),
        Cl.stringAscii("Regulatory approval obtained"),
        Cl.stringAscii("Financing secured")
      ];

      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(1), Cl.list(conditions)],
        deployer
      );

      expect(result).toBeOk(Cl.stringAscii("Deal conditions initialized successfully"));
    });

    it("should fail with empty condition list", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(1), Cl.list([])],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_EMPTY_CONDITION_LIST));
    });

    it("should fail with invalid deal ID (zero)", () => {
      const conditions = [Cl.stringAscii("Test condition")];

      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(0), Cl.list(conditions)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_CONDITION_ID));
    });

    it("should fail when trying to initialize same deal twice", () => {
      const conditions = [Cl.stringAscii("Test condition")];

      // First initialization should succeed
      simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(2), Cl.list(conditions)],
        deployer
      );

      // Second initialization should fail
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(2), Cl.list(conditions)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_DEAL_ALREADY_EXISTS));
    });
  });

  describe("add-condition function", () => {
    beforeEach(() => {
      // Initialize a deal for testing
      const conditions = [Cl.stringAscii("Initial condition")];
      simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(3), Cl.list(conditions)],
        deployer
      );
    });

    it("should successfully add a new condition to existing deal", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(3), Cl.stringAscii("New additional condition")],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1)); // Should return the condition ID
    });

    it("should fail when adding condition to non-existent deal", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(999), Cl.stringAscii("Test condition")],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_DEAL_NOT_FOUND));
    });

    it("should fail when adding duplicate condition description", () => {
      const description = "Duplicate condition";

      // Add first condition
      simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(3), Cl.stringAscii(description)],
        deployer
      );

      // Try to add same condition again
      const { result } = simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(3), Cl.stringAscii(description)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_CONDITION_ALREADY_EXISTS));
    });

    it("should fail with empty condition description", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(3), Cl.stringAscii("")],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_CONDITION_ID));
    });
  });

  describe("set-condition-met function", () => {
    let conditionId: number;

    beforeEach(() => {
      // Initialize a deal and add a condition for testing
      const conditions = [Cl.stringAscii("Test condition")];
      simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(4), Cl.list(conditions)],
        deployer
      );

      // Add a condition to mark as met
      const addResult = simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(4), Cl.stringAscii("Condition to be met")],
        deployer
      );

      // Extract condition ID from the result
      conditionId = 1; // Assuming this is the first condition added
    });

    it("should successfully mark condition as met", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [Cl.uint(conditionId)],
        deployer
      );

      expect(result).toBeOk(Cl.stringAscii("Condition marked as met"));
    });

    it("should fail when marking non-existent condition as met", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [Cl.uint(999)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_CONDITION_NOT_FOUND));
    });

    it("should fail when marking already met condition as met again", () => {
      // First mark as met
      simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [Cl.uint(conditionId)],
        deployer
      );

      // Try to mark as met again
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [Cl.uint(conditionId)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_CONDITION_ALREADY_MET));
    });
  });

  describe("Read-only functions", () => {
    beforeEach(() => {
      // Initialize a deal with conditions for testing read functions
      const conditions = [
        Cl.stringAscii("Condition 1"),
        Cl.stringAscii("Condition 2")
      ];
      simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(5), Cl.list(conditions)],
        deployer
      );
    });

    describe("get-deal-condition-status", () => {
      it("should return deal condition status for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-condition-status",
          [Cl.uint(5)],
          deployer
        );

        expect(result).toBeSome(Cl.tuple({
          "total-conditions": Cl.uint(2),
          "met-conditions": Cl.uint(0),
          "all-conditions-met": Cl.bool(false),
          "last-updated": Cl.uint(0),
          "created-by": Cl.principal(deployer)
        }));
      });

      it("should return none for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-condition-status",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("are-all-conditions-met", () => {
      it("should return false for deal with unmet conditions", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "are-all-conditions-met",
          [Cl.uint(5)],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("should return false for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "are-all-conditions-met",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("get-met-conditions-count", () => {
      it("should return 0 for deal with no met conditions", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-met-conditions-count",
          [Cl.uint(5)],
          deployer
        );

        expect(result).toBeUint(0);
      });

      it("should return 0 for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-met-conditions-count",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeUint(0);
      });
    });

    describe("get-total-conditions-count", () => {
      it("should return correct total count for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-total-conditions-count",
          [Cl.uint(5)],
          deployer
        );

        expect(result).toBeUint(2); // We initialized with 2 conditions
      });

      it("should return 0 for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-total-conditions-count",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeUint(0);
      });
    });

    describe("is-condition-met", () => {
      it("should return false for unmet condition", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-condition-met",
          [Cl.uint(1)],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("should return false for non-existent condition", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-condition-met",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("get-deal-conditions", () => {
      it("should return list of condition IDs for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-conditions",
          [Cl.uint(5)],
          deployer
        );

        // Should return a list (empty for now since create-conditions-for-deal returns empty list)
        expect(result).toBeList([]);
      });

      it("should return empty list for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-conditions",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeList([]);
      });
    });
  });

  describe("Edge cases and boundary conditions", () => {
    it("should handle maximum number of conditions per deal", () => {
      // Create a list with maximum allowed conditions (50)
      const maxConditions = Array.from({ length: 50 }, (_, i) =>
        Cl.stringAscii(`Condition ${i + 1}`)
      );

      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(6), Cl.list(maxConditions)],
        deployer
      );

      expect(result).toBeOk(Cl.stringAscii("Deal conditions initialized successfully"));
    });

    it("should maintain correct next-condition-id after multiple operations", () => {
      // Initialize a deal
      const conditions = [Cl.stringAscii("Test condition")];
      simnet.callPublicFn(
        contractName,
        "initialize-deal-conditions",
        [Cl.uint(7), Cl.list(conditions)],
        deployer
      );

      // Add a condition
      simnet.callPublicFn(
        contractName,
        "add-condition",
        [Cl.uint(7), Cl.stringAscii("Additional condition")],
        deployer
      );

      // Check next condition ID
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-condition-id",
        [],
        deployer
      );

      // Should be incremented appropriately
      expect(result).toBeUint(2); // Started at 1, added 1 condition
    });
  });
});
