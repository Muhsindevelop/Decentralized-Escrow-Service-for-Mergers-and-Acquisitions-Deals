
import { describe, expect, it, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const accounts = simnet.getAccounts();
const deployer = accounts.get("deployer")!;
const uploader1 = accounts.get("wallet_1")!;
const uploader2 = accounts.get("wallet_2")!;
const unauthorized = accounts.get("wallet_3")!;

const contractName = "deal-metadata-store";

// Error codes from the contract
const ERR_NOT_AUTHORIZED = 300;
const ERR_DEAL_NOT_FOUND = 301;
const ERR_METADATA_ALREADY_EXISTS = 302;
const ERR_INVALID_DEAL_ID = 303;
const ERR_INVALID_URI = 304;
const ERR_INVALID_HASH = 305;
const ERR_METADATA_NOT_FOUND = 306;
const ERR_UNAUTHORIZED_UPDATE = 307;

// Test data
const sampleGaiaUri = "gaia://hub.blockstack.org/1234567890abcdef/deal-agreement.pdf";
const sampleDocHash = new Uint8Array(32).fill(1); // 32-byte hash filled with 1s
const sampleDescription = "Main M&A Agreement Document";
const sampleDocumentType = "legal-agreement";

describe("deal-metadata-store contract tests", () => {

  describe("Contract initialization", () => {
    it("should initialize with next-metadata-id as 1", () => {
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-metadata-id",
        [],
        deployer
      );

      expect(result).toBeUint(1);
    });
  });

  describe("anchor-agreement-hash function", () => {
    it("should successfully anchor primary agreement hash", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(1),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Agreement hash anchored successfully"));
    });

    it("should fail with invalid deal ID (zero)", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(0),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_DEAL_ID));
    });

    it("should fail with empty URI", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(2),
          Cl.stringAscii(""),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_URI));
    });

    it("should fail with invalid hash length", () => {
      const invalidHash = new Uint8Array(16).fill(1); // Wrong length (16 instead of 32)

      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(3),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(invalidHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_HASH));
    });

    it("should fail when trying to anchor same deal twice", () => {
      // First anchor should succeed
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(4),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      // Second anchor should fail
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(4),
          Cl.stringAscii("different-uri.pdf"),
          Cl.buffer(new Uint8Array(32).fill(2)),
          Cl.stringAscii("Different description"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_METADATA_ALREADY_EXISTS));
    });

    it("should fail with duplicate document hash for same deal", () => {
      const duplicateHash = new Uint8Array(32).fill(5);

      // First anchor with this hash
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(5),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(duplicateHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      // Try to anchor same deal with same hash (should fail)
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(5), // Same deal ID
          Cl.stringAscii("different-uri.pdf"),
          Cl.buffer(duplicateHash),
          Cl.stringAscii("Different description"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_METADATA_ALREADY_EXISTS));
    });

    it("should allow same document hash for different deals", () => {
      const duplicateHash = new Uint8Array(32).fill(6);

      // First anchor with this hash
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(7),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(duplicateHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      // Anchor different deal with same hash (should succeed)
      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(8), // Different deal ID
          Cl.stringAscii("different-uri.pdf"),
          Cl.buffer(duplicateHash),
          Cl.stringAscii("Different description"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Agreement hash anchored successfully"));
    });
  });

  describe("add-metadata function", () => {
    beforeEach(() => {
      // Anchor primary metadata for testing additional metadata
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(10),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );
    });

    it("should successfully add additional metadata", () => {
      const additionalHash = new Uint8Array(32).fill(10);

      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(10),
          Cl.stringAscii("gaia://hub.blockstack.org/due-diligence.pdf"),
          Cl.buffer(additionalHash),
          Cl.stringAscii("Due diligence report"),
          Cl.stringAscii("due-diligence"),
          Cl.bool(false)
        ],
        uploader2
      );

      expect(result).toBeOk(Cl.uint(1)); // Should return metadata ID
    });

    it("should fail with invalid deal ID", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(0),
          Cl.stringAscii("test-uri.pdf"),
          Cl.buffer(new Uint8Array(32).fill(11)),
          Cl.stringAscii("Test description"),
          Cl.stringAscii("test-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_DEAL_ID));
    });

    it("should fail with duplicate document hash", () => {
      const duplicateHash = new Uint8Array(32).fill(12);

      // Add first metadata
      simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(10),
          Cl.stringAscii("first-doc.pdf"),
          Cl.buffer(duplicateHash),
          Cl.stringAscii("First document"),
          Cl.stringAscii("first-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      // Try to add with same hash
      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(10),
          Cl.stringAscii("second-doc.pdf"),
          Cl.buffer(duplicateHash),
          Cl.stringAscii("Second document"),
          Cl.stringAscii("second-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_METADATA_ALREADY_EXISTS));
    });

    it("should fail with empty URI", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(10),
          Cl.stringAscii(""),
          Cl.buffer(new Uint8Array(32).fill(13)),
          Cl.stringAscii("Test description"),
          Cl.stringAscii("test-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_URI));
    });

    it("should fail with invalid hash length", () => {
      const invalidHash = new Uint8Array(20).fill(1); // Wrong length

      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(10),
          Cl.stringAscii("test-uri.pdf"),
          Cl.buffer(invalidHash),
          Cl.stringAscii("Test description"),
          Cl.stringAscii("test-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_INVALID_HASH));
    });
  });

  describe("update-metadata function", () => {
    let metadataId: number;

    beforeEach(() => {
      // Anchor primary metadata
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(20),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      // Add additional metadata
      const addResult = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(20),
          Cl.stringAscii("additional-doc.pdf"),
          Cl.buffer(new Uint8Array(32).fill(20)),
          Cl.stringAscii("Additional document"),
          Cl.stringAscii("additional"),
          Cl.bool(true)
        ],
        uploader1
      );

      metadataId = 1; // Assuming this is the first additional metadata
    });

    it("should successfully update primary metadata by original uploader", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(20),
          Cl.uint(0), // 0 for primary metadata
          Cl.stringAscii("updated-primary-uri.pdf"),
          Cl.stringAscii("Updated primary description")
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Primary metadata updated successfully"));
    });

    it("should successfully update additional metadata by original uploader", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(0), // Not used for additional metadata
          Cl.uint(metadataId),
          Cl.stringAscii("updated-additional-uri.pdf"),
          Cl.stringAscii("Updated additional description")
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Additional metadata updated successfully"));
    });

    it("should fail when unauthorized user tries to update primary metadata", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(20),
          Cl.uint(0),
          Cl.stringAscii("unauthorized-update.pdf"),
          Cl.stringAscii("Unauthorized update")
        ],
        unauthorized
      );

      expect(result).toBeErr(Cl.uint(ERR_UNAUTHORIZED_UPDATE));
    });

    it("should fail when unauthorized user tries to update additional metadata", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(0),
          Cl.uint(metadataId),
          Cl.stringAscii("unauthorized-update.pdf"),
          Cl.stringAscii("Unauthorized update")
        ],
        unauthorized
      );

      expect(result).toBeErr(Cl.uint(ERR_UNAUTHORIZED_UPDATE));
    });

    it("should fail when updating non-existent primary metadata", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(999), // Non-existent deal
          Cl.uint(0),
          Cl.stringAscii("test-uri.pdf"),
          Cl.stringAscii("Test description")
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_METADATA_NOT_FOUND));
    });

    it("should fail when updating non-existent additional metadata", () => {
      const { result } = simnet.callPublicFn(
        contractName,
        "update-metadata",
        [
          Cl.uint(0),
          Cl.uint(999), // Non-existent metadata ID
          Cl.stringAscii("test-uri.pdf"),
          Cl.stringAscii("Test description")
        ],
        uploader1
      );

      expect(result).toBeErr(Cl.uint(ERR_METADATA_NOT_FOUND));
    });
  });

  describe("Read-only functions", () => {
    beforeEach(() => {
      // Set up test data
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(30),
          Cl.stringAscii(sampleGaiaUri),
          Cl.buffer(sampleDocHash),
          Cl.stringAscii(sampleDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(30),
          Cl.stringAscii("additional-doc.pdf"),
          Cl.buffer(new Uint8Array(32).fill(30)),
          Cl.stringAscii("Additional document"),
          Cl.stringAscii("due-diligence"),
          Cl.bool(false)
        ],
        uploader2
      );
    });

    describe("get-metadata", () => {
      it("should return primary metadata for existing deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-metadata",
          [Cl.uint(30)],
          deployer
        );

        expect(result).toBeSome(Cl.tuple({
          "gaia-uri": Cl.stringAscii(sampleGaiaUri),
          "doc-hash-sha256": Cl.buffer(sampleDocHash),
          "upload-timestamp": Cl.uint(0),
          "uploaded-by": Cl.principal(uploader1),
          "description": Cl.stringAscii(sampleDescription),
          "is-public": Cl.bool(true),
          "last-updated": Cl.uint(0)
        }));
      });

      it("should return none for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-metadata",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("get-additional-metadata", () => {
      it("should return additional metadata for existing metadata ID", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-additional-metadata",
          [Cl.uint(1)], // First additional metadata
          deployer
        );

        expect(result).toBeSome(Cl.tuple({
          "deal-id": Cl.uint(30),
          "gaia-uri": Cl.stringAscii("additional-doc.pdf"),
          "doc-hash-sha256": Cl.buffer(new Uint8Array(32).fill(30)),
          "upload-timestamp": Cl.uint(0),
          "uploaded-by": Cl.principal(uploader2),
          "description": Cl.stringAscii("Additional document"),
          "document-type": Cl.stringAscii("due-diligence"),
          "is-public": Cl.bool(false),
          "last-updated": Cl.uint(0)
        }));
      });

      it("should return none for non-existent metadata ID", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-additional-metadata",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeNone();
      });
    });

    describe("get-deal-metadata-list", () => {
      it("should return list of metadata IDs for deal with additional metadata", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-metadata-list",
          [Cl.uint(30)],
          deployer
        );

        expect(result).toBeList([Cl.uint(1)]);
      });

      it("should return empty list for deal with no additional metadata", () => {
        // Create a deal with only primary metadata
        simnet.callPublicFn(
          contractName,
          "anchor-agreement-hash",
          [
            Cl.uint(31),
            Cl.stringAscii("primary-only.pdf"),
            Cl.buffer(new Uint8Array(32).fill(31)),
            Cl.stringAscii("Primary only"),
            Cl.bool(true)
          ],
          uploader1
        );

        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-metadata-list",
          [Cl.uint(31)],
          deployer
        );

        expect(result).toBeList([]);
      });

      it("should return empty list for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-deal-metadata-list",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeList([]);
      });
    });

    describe("verify-document-hash", () => {
      it("should return true for existing document hash", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "verify-document-hash",
          [Cl.uint(30), Cl.buffer(sampleDocHash)],
          deployer
        );

        expect(result).toBeBool(true);
      });

      it("should return false for non-existent document hash", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "verify-document-hash",
          [Cl.uint(30), Cl.buffer(new Uint8Array(32).fill(99))],
          deployer
        );

        expect(result).toBeBool(false);
      });

      it("should return false for non-existent deal", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "verify-document-hash",
          [Cl.uint(999), Cl.buffer(sampleDocHash)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("has-primary-metadata", () => {
      it("should return true for deal with primary metadata", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "has-primary-metadata",
          [Cl.uint(30)],
          deployer
        );

        expect(result).toBeBool(true);
      });

      it("should return false for deal without primary metadata", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "has-primary-metadata",
          [Cl.uint(999)],
          deployer
        );

        expect(result).toBeBool(false);
      });
    });

    describe("get-metadata-count", () => {
      it("should return correct count of additional metadata", () => {
        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-metadata-count",
          [Cl.uint(30)],
          deployer
        );

        expect(result).toBeUint(1); // One additional metadata
      });

      it("should return 0 for deal with no additional metadata", () => {
        // Create a deal with only primary metadata
        simnet.callPublicFn(
          contractName,
          "anchor-agreement-hash",
          [
            Cl.uint(32),
            Cl.stringAscii("primary-only-2.pdf"),
            Cl.buffer(new Uint8Array(32).fill(32)),
            Cl.stringAscii("Primary only 2"),
            Cl.bool(true)
          ],
          uploader1
        );

        const { result } = simnet.callReadOnlyFn(
          contractName,
          "get-metadata-count",
          [Cl.uint(32)],
          deployer
        );

        expect(result).toBeUint(0);
      });
    });
  });

  describe("Edge cases and boundary conditions", () => {
    it("should handle maximum URI length", () => {
      const maxUri = "a".repeat(512); // Maximum allowed length

      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(40),
          Cl.stringAscii(maxUri),
          Cl.buffer(new Uint8Array(32).fill(40)),
          Cl.stringAscii("Max URI test"),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Agreement hash anchored successfully"));
    });

    it("should handle maximum description length", () => {
      const maxDescription = "a".repeat(256); // Maximum allowed length

      const { result } = simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(41),
          Cl.stringAscii("test-uri.pdf"),
          Cl.buffer(new Uint8Array(32).fill(41)),
          Cl.stringAscii(maxDescription),
          Cl.bool(true)
        ],
        uploader1
      );

      expect(result).toBeOk(Cl.stringAscii("Agreement hash anchored successfully"));
    });

    it("should maintain correct next-metadata-id after multiple operations", () => {
      // Anchor primary metadata
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(42),
          Cl.stringAscii("test-primary.pdf"),
          Cl.buffer(new Uint8Array(32).fill(42)),
          Cl.stringAscii("Test primary"),
          Cl.bool(true)
        ],
        uploader1
      );

      // Add additional metadata
      simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(42),
          Cl.stringAscii("test-additional.pdf"),
          Cl.buffer(new Uint8Array(32).fill(43)),
          Cl.stringAscii("Test additional"),
          Cl.stringAscii("test-type"),
          Cl.bool(true)
        ],
        uploader1
      );

      // Check next metadata ID
      const { result } = simnet.callReadOnlyFn(
        contractName,
        "get-next-metadata-id",
        [],
        deployer
      );

      // Should be incremented appropriately
      expect(result).toBeUint(2); // Started at 1, added 1 additional metadata
    });

    it("should handle multiple uploaders for same deal", () => {
      // Uploader1 anchors primary metadata
      simnet.callPublicFn(
        contractName,
        "anchor-agreement-hash",
        [
          Cl.uint(43),
          Cl.stringAscii("primary-by-uploader1.pdf"),
          Cl.buffer(new Uint8Array(32).fill(44)),
          Cl.stringAscii("Primary by uploader1"),
          Cl.bool(true)
        ],
        uploader1
      );

      // Uploader2 adds additional metadata
      const { result } = simnet.callPublicFn(
        contractName,
        "add-metadata",
        [
          Cl.uint(43),
          Cl.stringAscii("additional-by-uploader2.pdf"),
          Cl.buffer(new Uint8Array(32).fill(45)),
          Cl.stringAscii("Additional by uploader2"),
          Cl.stringAscii("collaboration"),
          Cl.bool(true)
        ],
        uploader2
      );

      expect(result).toBeOk(Cl.uint(1)); // Should succeed and return metadata ID
    });
  });
});
