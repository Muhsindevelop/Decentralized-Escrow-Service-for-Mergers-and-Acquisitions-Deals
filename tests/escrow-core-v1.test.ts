
import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const buyer = accounts.get("wallet_1")!;
const seller = accounts.get("wallet_2")!;
const arbiter = accounts.get("wallet_3")!;
const unauthorized = accounts.get("wallet_4")!;

const contractName = "escrow-core-v1";

// Error codes from the contract
const ERR_NOT_AUTHORIZED = 400;
const ERR_DEAL_NOT_FOUND = 401;
const ERR_DEAL_ALREADY_EXISTS = 402;
const ERR_INVALID_DEAL_ID = 403;
const ERR_INVALID_AMOUNT = 404;
const ERR_INVALID_ASSET_TYPE = 405;
const ERR_DEAL_NOT_ACTIVE = 406;
const ERR_DEAL_ALREADY_FUNDED = 407;
const ERR_INSUFFICIENT_FUNDS = 408;
const ERR_CONDITIONS_NOT_MET = 409;
const ERR_RELEASE_NOT_REQUESTED = 410;
const ERR_DISPUTE_ALREADY_RESOLVED = 411;
const ERR_INVALID_PARTICIPANT = 412;
const ERR_TRANSFER_FAILED = 413;
const ERR_DEAL_EXPIRED = 414;
const ERR_INVALID_EXPIRY = 415;

// Deal status constants
const DEAL_STATUS_PENDING = 1;
const DEAL_STATUS_FUNDED = 2;
const DEAL_STATUS_RELEASE_REQUESTED = 3;
const DEAL_STATUS_COMPLETED = 4;
const DEAL_STATUS_DISPUTED = 5;
const DEAL_STATUS_CANCELLED = 6;

// Asset type constants
const ASSET_TYPE_STX = 1;
const ASSET_TYPE_SIP010 = 2;
const ASSET_TYPE_SBTC = 3;

// Test data
const sampleConditions = [
  Cl.stringAscii("Due diligence completed"),
  Cl.stringAscii("Regulatory approval obtained"),
  Cl.stringAscii("Financing secured")
];

describe("escrow-core-v1 contract tests", () => {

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

  describe("initialize-deal function", () => {
    it("should successfully initialize a new deal with arbiter", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(arbiter)),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000), // 1 STX in microSTX
          Cl.uint(1000), // 1000 blocks expiry
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1)); // Should return deal ID
    });

    it("should successfully initialize a new deal without arbiter", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(2000000), // 2 STX in microSTX
          Cl.uint(2000), // 2000 blocks expiry
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1)); // Should return deal ID
    });

    it("should fail when buyer and seller are the same", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(buyer), // Same as buyer
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_PARTICIPANT));
    });

    it("should fail with zero escrow amount", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(0), // Zero amount
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_AMOUNT));
    });

    it("should fail with invalid asset type", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(999), // Invalid asset type
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_ASSET_TYPE));
    });

    it("should fail with zero expiry blocks", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(0), // Zero expiry
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_EXPIRY));
    });

    it("should fail with empty conditions list", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list([]) // Empty conditions
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_CONDITIONS_NOT_MET));
    });

    it("should fail when arbiter is same as buyer", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(buyer)), // Arbiter same as buyer
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_PARTICIPANT));
    });

    it("should fail when arbiter is same as seller", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(seller)), // Arbiter same as seller
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_PARTICIPANT));
    });

    it("should increment deal ID for subsequent deals", () => {
      // Create first deal
      simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      // Create second deal
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(2000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeOk(Cl.uint(2)); // Should return incremented deal ID
    });
  });

  describe("deposit-funds function", () => {
    let dealId: number;

    beforeEach(() => {
      // Initialize a deal for testing deposits
      const initResult = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(arbiter)),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000), // 1 STX
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      dealId = 1; // Assuming this is the first deal
    });

    it("should successfully deposit STX funds by buyer", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "deposit-funds",
        [
          Cl.uint(dealId),
          Cl.uint(500000), // 0.5 STX
          Cl.none()
        ],
        buyer
      );

      expect(result).toBeOk(Cl.stringAscii("Deposit successful"));
    });

    it("should successfully deposit STX funds by seller", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "deposit-funds",
        [
          Cl.uint(dealId),
          Cl.uint(500000), // 0.5 STX
          Cl.none()
        ],
        seller
      );

      expect(result).toBeOk(Cl.stringAscii("Deposit successful"));
    });

    it("should fail when unauthorized user tries to deposit", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "deposit-funds",
        [
          Cl.uint(dealId),
          Cl.uint(500000),
          Cl.none()
        ],
        unauthorized
      );

      expect(result).toBeErr(Cl.uint(ERR_NOT_AUTHORIZED));
    });

    it("should fail with zero deposit amount", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "deposit-funds",
        [
          Cl.uint(dealId),
          Cl.uint(0), // Zero amount
          Cl.none()
        ],
        buyer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_AMOUNT));
    });

    it("should fail for non-existent deal", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "deposit-funds",
        [
          Cl.uint(999), // Non-existent deal
          Cl.uint(500000),
          Cl.none()
        ],
        buyer
      );

      expect(result).toBeErr(Cl.uint(ERR_DEAL_NOT_FOUND));
    });
  });

  describe("set-condition-met function", () => {
    let dealId: number;

    beforeEach(() => {
      // Initialize a deal for testing conditions
      simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(arbiter)),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      dealId = 1;
    });

    it("should successfully mark condition as met by buyer", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(dealId),
          Cl.uint(0) // First condition
        ],
        buyer
      );

      expect(result).toBeOk(Cl.stringAscii("Condition marked as met"));
    });

    it("should successfully mark condition as met by seller", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(dealId),
          Cl.uint(1) // Second condition
        ],
        seller
      );

      expect(result).toBeOk(Cl.stringAscii("Condition marked as met"));
    });

    it("should successfully mark condition as met by arbiter", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(dealId),
          Cl.uint(2) // Third condition
        ],
        arbiter
      );

      expect(result).toBeOk(Cl.stringAscii("Condition marked as met"));
    });

    it("should fail when unauthorized user tries to mark condition", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(dealId),
          Cl.uint(0)
        ],
        unauthorized
      );

      expect(result).toBeErr(Cl.uint(ERR_NOT_AUTHORIZED));
    });

    it("should fail for non-existent deal", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(999), // Non-existent deal
          Cl.uint(0)
        ],
        buyer
      );

      expect(result).toBeErr(Cl.uint(ERR_DEAL_NOT_FOUND));
    });

    it("should fail for invalid condition index", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "set-condition-met",
        [
          Cl.uint(dealId),
          Cl.uint(999) // Invalid condition index
        ],
        buyer
      );

      expect(result).toBeErr(Cl.uint(ERR_CONDITIONS_NOT_MET));
    });
  });

  describe("Read-only functions", () => {
    let dealId: number;

    beforeEach(() => {
      // Initialize a deal for testing read functions
      const initResult = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.some(Cl.principal(arbiter)),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      dealId = 1;
    });

    describe("get-deal", () => {
      it("should return deal information for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal",
          [Cl.uint(dealId)],
          deployer
        );

        expect(result).toBeSome(Cl.tuple({
          "buyer": Cl.principal(buyer),
          "seller": Cl.principal(seller),
          "arbiter": Cl.some(Cl.principal(arbiter)),
          "asset-type": Cl.uint(ASSET_TYPE_STX),
          "asset-contract": Cl.none(),
          "escrow-amount": Cl.uint(1000000),
          "buyer-deposit": Cl.uint(0),
          "seller-deposit": Cl.uint(0),
          "status": Cl.uint(DEAL_STATUS_PENDING),
          "conditions-met": Cl.bool(false),
          "release-requested-by": Cl.none(),
          "release-request-block": Cl.none(),
          "dispute-raised-by": Cl.none(),
          "dispute-block": Cl.none(),
          "created-at": Cl.uint(0),
          "expires-at": Cl.uint(1000),
          "created-by": Cl.principal(deployer)
        }));
      });

      it("should return none for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("get-deal-conditions", () => {
      it("should return conditions for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-conditions",
          [Cl.uint(dealId)],
          deployer
        );

        expect(result).toBeList(sampleConditions);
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

    describe("is-condition-met", () => {
      it("should return false for unmet condition", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-condition-met",
          [Cl.uint(dealId), Cl.uint(0)],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("should return false for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-condition-met",
          [Cl.uint(999), Cl.uint(0)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("are-all-conditions-met", () => {
      it("should return false for deal with unmet conditions", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "are-all-conditions-met",
          [Cl.uint(dealId)],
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

    describe("is-deal-expired", () => {
      it("should return false for non-expired deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-deal-expired",
          [Cl.uint(dealId)],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("should return false for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "is-deal-expired",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });
  });

  describe("Edge cases and boundary conditions", () => {
    it("should handle maximum expiry blocks", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(52560), // Maximum allowed expiry
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1));
    });

    it("should fail with expiry blocks exceeding maximum", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(52561), // Exceeds maximum
          Cl.list(sampleConditions)
        ],
        deployer
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_EXPIRY));
    });

    it("should handle maximum number of conditions", () => {
      const maxConditions = Array.from({ length: 50 }, (_, i) =>
        Cl.stringAscii(`Condition ${i + 1}`)
      );

      const { result } = simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(maxConditions)
        ],
        deployer
      );

      expect(result).toBeOk(Cl.uint(1));
    });

    it("should maintain correct next-deal-id after multiple deals", () => {
      // Create multiple deals
      simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(1000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      simnet.callPublicFn(
        contractName,
        "initialize-deal",
        [
          Cl.principal(buyer),
          Cl.principal(seller),
          Cl.none(),
          Cl.uint(ASSET_TYPE_STX),
          Cl.none(),
          Cl.uint(2000000),
          Cl.uint(1000),
          Cl.list(sampleConditions)
        ],
        deployer
      );

      // Check next deal ID
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-deal-id",
        [],
        deployer
      );

      expect(result).toBeUint(3); // Should be incremented to 3
    });
  });
});
