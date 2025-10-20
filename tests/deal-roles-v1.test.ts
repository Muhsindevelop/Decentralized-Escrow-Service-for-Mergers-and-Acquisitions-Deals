
import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const buyer = accounts.get("wallet_1")!;
const seller = accounts.get("wallet_2")!;
const arbiter = accounts.get("wallet_3")!;
const unauthorized = accounts.get("wallet_4")!;

// Contract name
const contractName = "deal-roles-v1";

// Error codes
const ERR_NOT_AUTHORIZED = 100;
const ERR_DEAL_NOT_FOUND = 101;
const ERR_DEAL_ALREADY_EXISTS = 102;
const ERR_INVALID_ROLE = 103;
const ERR_SAME_ADDRESS_MULTIPLE_ROLES = 104;
const ERR_INVALID_DEAL_ID = 105;

// Role constants
const ROLE_BUYER = 1;
const ROLE_SELLER = 2;
const ROLE_ARBITER = 3;

describe("deal-roles-v1 contract tests", () => {
  beforeEach(() => {
    // Reset simnet state before each test
    simnet.mineEmptyBlocks(1);
  });

  describe("Contract initialization", () => {
    it("should initialize with next-deal-id as 1", () => {
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-deal-id",
        [],
        deployer
      );
      expect(result).toBeUint(1);
    });
  });

  describe("register-deal-roles function", () => {
    it("should successfully register roles for a new deal with arbiter", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.some(Cl.principal(arbiter))],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1)); // First deal should have ID 1
    });

    it("should successfully register roles for a new deal without arbiter", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.none()],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1));
    });

    it("should increment deal ID for subsequent deals", () => {
      // Register first deal
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.none()],
        deployer
      );

      // Register second deal
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(accounts.get("wallet_5")!), Cl.principal(accounts.get("wallet_6")!), Cl.none()],
        deployer
      );

      expect(result).toBeOk(Cl.uint(2)); // Second deal should have ID 2
    });

    it("should fail when buyer and seller are the same address", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(buyer), Cl.none()],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_SAME_ADDRESS_MULTIPLE_ROLES));
    });

    it("should fail when buyer and arbiter are the same address", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.some(Cl.principal(buyer))],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_SAME_ADDRESS_MULTIPLE_ROLES));
    });

    it("should fail when seller and arbiter are the same address", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.some(Cl.principal(seller))],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_SAME_ADDRESS_MULTIPLE_ROLES));
    });
  });

  describe("verify-role-authorization function", () => {
    beforeEach(() => {
      // Register a deal for testing authorization
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [Cl.principal(buyer), Cl.principal(seller), Cl.some(Cl.principal(arbiter))],
        deployer
      );
    });

    it("should verify buyer role correctly", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(buyer), Cl.uint(ROLE_BUYER)],
        deployer
      );

      expect(result).toBeOk(Cl.bool(true));
    });

    it("should verify seller role correctly", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(seller), Cl.uint(ROLE_SELLER)],
        deployer
      );

      expect(result).toBeOk(Cl.bool(true));
    });

    it("should verify arbiter role correctly", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(arbiter), Cl.uint(ROLE_ARBITER)],
        deployer
      );

      expect(result).toBeOk(Cl.bool(true));
    });

    it("should return false for wrong role", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(buyer), Cl.uint(ROLE_SELLER)], // buyer trying to verify as seller
        deployer
      );

      expect(result).toBeOk(Cl.bool(false));
    });

    it("should return false for unauthorized address", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(unauthorized), Cl.uint(ROLE_BUYER)],
        deployer
      );

      expect(result).toBeOk(Cl.bool(false));
    });

    it("should fail for non-existent deal", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(999), Cl.principal(buyer), Cl.uint(ROLE_BUYER)],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_DEAL_NOT_FOUND));
    });

    it("should fail for invalid role", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "verify-role-authorization",
        [Cl.uint(1), Cl.principal(buyer), Cl.uint(999)], // Invalid role
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_ROLE));
    });
  });

  describe("Read-only functions", () => {
    beforeEach(() => {
      // Register a deal for testing read functions
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [buyer, seller, `(some ${arbiter})`],
        deployer
      );
    });

    describe("get-deal-roles", () => {
      it("should return deal roles for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-roles",
          [1],
          deployer
        );

        expect(result).toBeSome();
        // The result should be a tuple with buyer, seller, arbiter, created-at, created-by
      });

      it("should return none for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-roles",
          [999],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("get-address-role", () => {
      it("should return correct role for buyer", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-address-role",
          [1, buyer],
          deployer
        );

        expect(result).toBeSome();
        expect(result).toBeUint(ROLE_BUYER);
      });

      it("should return correct role for seller", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-address-role",
          [1, seller],
          deployer
        );

        expect(result).toBeSome();
        expect(result).toBeUint(ROLE_SELLER);
      });

      it("should return correct role for arbiter", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-address-role",
          [1, arbiter],
          deployer
        );

        expect(result).toBeSome();
        expect(result).toBeUint(ROLE_ARBITER);
      });

      it("should return none for address with no role", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-address-role",
          [1, unauthorized],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("Role checking functions", () => {
      it("is-buyer should return true for buyer address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-buyer",
          [1, buyer],
          deployer
        );

        expect(result).toBeBool(true);
      });

      it("is-buyer should return false for non-buyer address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-buyer",
          [1, seller],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("is-seller should return true for seller address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-seller",
          [1, seller],
          deployer
        );

        expect(result).toBeBool(true);
      });

      it("is-seller should return false for non-seller address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-seller",
          [1, buyer],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("is-arbiter should return true for arbiter address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-arbiter",
          [1, arbiter],
          deployer
        );

        expect(result).toBeBool(true);
      });

      it("is-arbiter should return false for non-arbiter address", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-arbiter",
          [1, buyer],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("get-deals-for-address", () => {
      it("should return list of deals for address with roles", () => {
        // Register another deal with the same buyer
        simnet.callPublicFn(
          contractName,
          "register-deal-roles",
          [buyer, accounts.get("wallet_5")!, "none"],
          deployer
        );

        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deals-for-address",
          [buyer],
          deployer
        );

        expect(result).toBeList();
        // Should contain deal IDs 1 and 2
      });

      it("should return empty list for address with no roles", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deals-for-address",
          [unauthorized],
          deployer
        );

        expect(result).toBeList();
        // Should be empty list
      });
    });
  });

  describe("Edge cases and boundary conditions", () => {
    it("should handle deal without arbiter correctly", () => {
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [buyer, seller, "none"],
        deployer
      );

      // Verify that arbiter role check returns false
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "is-arbiter",
        [1, arbiter],
        deployer
      );

      expect(result).toBeBool(false);
    });

    it("should handle multiple deals with same participants", () => {
      // Register first deal
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [buyer, seller, `(some ${arbiter})`],
        deployer
      );

      // Register second deal with same participants
      const { result } = simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [buyer, seller, `(some ${arbiter})`],
        deployer
      );

      expect(result).toBeOk();
      expect(result).toBeUint(2);

      // Verify both deals exist and have correct roles
      const deal1Buyer = simnet.callReadOnlyFn(
        contractName,
        "is-buyer",
        [1, buyer],
        deployer
      );
      const deal2Buyer = simnet.callReadOnlyFn(
        contractName,
        "is-buyer",
        [2, buyer],
        deployer
      );

      expect(deal1Buyer.result).toBeBool(true);
      expect(deal2Buyer.result).toBeBool(true);
    });

    it("should maintain correct next-deal-id after multiple registrations", () => {
      // Register multiple deals
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [buyer, seller, "none"],
        deployer
      );
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [accounts.get("wallet_5")!, accounts.get("wallet_6")!, "none"],
        deployer
      );
      simnet.callPublicFn(
        contractName,
        "register-deal-roles",
        [accounts.get("wallet_7")!, accounts.get("wallet_8")!, "none"],
        deployer
      );

      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-deal-id",
        [],
        deployer
      );

      expect(result).toBeUint(4); // Should be 4 after registering 3 deals
    });
  });
});
