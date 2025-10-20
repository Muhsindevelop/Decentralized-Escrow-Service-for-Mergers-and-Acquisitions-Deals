;; title: deal-metadata-store
;; version: 1.0.0
;; summary: Metadata Storage Module for M&A Escrow Deals
;; description: This contract manages off-chain references for legal agreements using Gaia storage.
;;              It provides secure anchoring of document hashes and metadata URIs while maintaining
;;              privacy and ensuring on-chain proof of existence. The contract stores references to
;;              legal documents, due diligence materials, and other deal-related metadata without
;;              exposing sensitive information on-chain.
;;              This contract is designed to be independent and does not import other contracts.

;; traits
;;

;; token definitions
;;

;; constants
;;

;; Error codes for metadata storage operations
(define-constant ERR-NOT-AUTHORIZED (err u300))
(define-constant ERR-DEAL-NOT-FOUND (err u301))
(define-constant ERR-METADATA-ALREADY-EXISTS (err u302))
(define-constant ERR-INVALID-DEAL-ID (err u303))
(define-constant ERR-INVALID-URI (err u304))
(define-constant ERR-INVALID-HASH (err u305))
(define-constant ERR-METADATA-NOT-FOUND (err u306))
(define-constant ERR-UNAUTHORIZED-UPDATE (err u307))

;; Maximum length for Gaia URI (reasonable limit for storage efficiency)
(define-constant MAX-URI-LENGTH u512)

;; Maximum length for document description
(define-constant MAX-DESCRIPTION-LENGTH u256)

;; data vars
;;

;; Global counter for generating unique metadata IDs
(define-data-var next-metadata-id uint u1)

;; data maps
;;

;; Maps deal ID to its primary metadata record
;; This stores the main legal agreement and core deal documents
(define-map DealMetaData
  uint  ;; deal-id
  {
    gaia-uri: (string-ascii 512),     ;; Gaia storage URI for the document
    doc-hash-sha256: (buff 32),       ;; SHA-256 hash of the document for integrity verification
    upload-timestamp: uint,           ;; Block height when metadata was anchored
    uploaded-by: principal,           ;; Address that uploaded the metadata
    description: (string-ascii 256),  ;; Human-readable description of the document
    is-public: bool,                  ;; Whether this metadata is publicly viewable
    last-updated: uint                ;; Block height of last update
  }
)

;; Maps metadata ID to additional document records for a deal
;; This allows multiple documents per deal (due diligence, amendments, etc.)
(define-map AdditionalMetadata
  uint  ;; metadata-id
  {
    deal-id: uint,                    ;; Which deal this metadata belongs to
    gaia-uri: (string-ascii 512),     ;; Gaia storage URI for the document
    doc-hash-sha256: (buff 32),       ;; SHA-256 hash of the document
    upload-timestamp: uint,           ;; Block height when metadata was anchored
    uploaded-by: principal,           ;; Address that uploaded the metadata
    description: (string-ascii 256),  ;; Human-readable description of the document
    document-type: (string-ascii 64), ;; Type of document (e.g., "due-diligence", "amendment")
    is-public: bool,                  ;; Whether this metadata is publicly viewable
    last-updated: uint                ;; Block height of last update
  }
)

;; Maps deal ID to list of additional metadata IDs
;; This enables efficient lookup of all documents for a deal
(define-map DealMetadataList
  uint  ;; deal-id
  (list 100 uint)  ;; list of metadata IDs (max 100 additional documents per deal)
)

;; Maps (deal-id, doc-hash) to metadata-id for duplicate prevention
;; This prevents uploading the same document multiple times
(define-map DocumentHashLookup
  { deal-id: uint, doc-hash: (buff 32) }
  uint  ;; metadata-id (or 0 for primary metadata)
)

;; Maps principal to list of deal IDs they have uploaded metadata for
;; This enables users to find their uploaded documents
(define-map UploaderDeals
  principal
  (list 1000 uint)  ;; list of deal IDs (max 1000 deals per uploader)
)

;; public functions
;;

;; Anchor the primary legal agreement hash for a deal
;; This stores the main deal document with its hash for integrity verification
;; @param deal-id: The deal ID to anchor metadata for
;; @param gaia-uri: The Gaia storage URI where the document is stored
;; @param doc-hash: SHA-256 hash of the document for integrity verification
;; @param description: Human-readable description of the document
;; @param is-public: Whether this metadata should be publicly viewable
;; @returns: Response with success message or error code
(define-public (anchor-agreement-hash (deal-id uint) (gaia-uri (string-ascii 512)) (doc-hash (buff 32)) (description (string-ascii 256)) (is-public bool))
  (let
    (
      (current-block u0) ;; Using u0 for now, will be replaced with proper block height function
    )
    ;; Validate inputs
    (asserts! (> deal-id u0) ERR-INVALID-DEAL-ID)
    (asserts! (> (len gaia-uri) u0) ERR-INVALID-URI)
    (asserts! (<= (len gaia-uri) MAX-URI-LENGTH) ERR-INVALID-URI)
    (asserts! (is-eq (len doc-hash) u32) ERR-INVALID-HASH)
    (asserts! (<= (len description) MAX-DESCRIPTION-LENGTH) ERR-INVALID-URI)

    ;; Ensure deal doesn't already have primary metadata
    (asserts! (is-none (map-get? DealMetaData deal-id)) ERR-METADATA-ALREADY-EXISTS)

    ;; Check for duplicate document hash
    (asserts! (is-none (map-get? DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash }))
              ERR-METADATA-ALREADY-EXISTS)

    ;; Store the primary metadata
    (map-set DealMetaData deal-id {
      gaia-uri: gaia-uri,
      doc-hash-sha256: doc-hash,
      upload-timestamp: current-block,
      uploaded-by: tx-sender,
      description: description,
      is-public: is-public,
      last-updated: current-block
    })

    ;; Add to document hash lookup for duplicate prevention
    (map-set DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash } u0)

    ;; Update uploader's deal list
    (update-uploader-deals tx-sender deal-id)

    (ok "Agreement hash anchored successfully")
  )
)

;; Add additional metadata for a deal (due diligence, amendments, etc.)
;; This allows storing multiple documents related to a single deal
;; @param deal-id: The deal ID to add metadata for
;; @param gaia-uri: The Gaia storage URI where the document is stored
;; @param doc-hash: SHA-256 hash of the document for integrity verification
;; @param description: Human-readable description of the document
;; @param document-type: Type of document (e.g., "due-diligence", "amendment")
;; @param is-public: Whether this metadata should be publicly viewable
;; @returns: Response with the metadata ID or error code
(define-public (add-metadata (deal-id uint) (gaia-uri (string-ascii 512)) (doc-hash (buff 32)) (description (string-ascii 256)) (document-type (string-ascii 64)) (is-public bool))
  (let
    (
      (current-block u0) ;; Using u0 for now
      (metadata-id (var-get next-metadata-id))
      (current-metadata-list (default-to (list) (map-get? DealMetadataList deal-id)))
    )
    ;; Validate inputs
    (asserts! (> deal-id u0) ERR-INVALID-DEAL-ID)
    (asserts! (> (len gaia-uri) u0) ERR-INVALID-URI)
    (asserts! (<= (len gaia-uri) MAX-URI-LENGTH) ERR-INVALID-URI)
    (asserts! (is-eq (len doc-hash) u32) ERR-INVALID-HASH)
    (asserts! (<= (len description) MAX-DESCRIPTION-LENGTH) ERR-INVALID-URI)
    (asserts! (> (len document-type) u0) ERR-INVALID-URI)

    ;; Check for duplicate document hash
    (asserts! (is-none (map-get? DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash }))
              ERR-METADATA-ALREADY-EXISTS)

    ;; Ensure we don't exceed maximum metadata per deal
    (asserts! (< (len current-metadata-list) u100) ERR-INVALID-URI)

    ;; Create the additional metadata record
    (map-set AdditionalMetadata metadata-id {
      deal-id: deal-id,
      gaia-uri: gaia-uri,
      doc-hash-sha256: doc-hash,
      upload-timestamp: current-block,
      uploaded-by: tx-sender,
      description: description,
      document-type: document-type,
      is-public: is-public,
      last-updated: current-block
    })

    ;; Add to document hash lookup for duplicate prevention
    (map-set DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash } metadata-id)

    ;; Update the deal's metadata list
    (let
      (
        (updated-metadata-list (unwrap! (as-max-len? (append current-metadata-list metadata-id) u100)
                                       ERR-INVALID-URI))
      )
      (map-set DealMetadataList deal-id updated-metadata-list)

      ;; Increment metadata ID counter
      (var-set next-metadata-id (+ metadata-id u1))

      ;; Update uploader's deal list
      (update-uploader-deals tx-sender deal-id)

      (ok metadata-id)
    )
  )
)

;; Update existing metadata (only by original uploader)
;; This allows updating document URIs or descriptions while maintaining integrity
;; @param deal-id: The deal ID (for primary metadata) or 0 (for additional metadata)
;; @param metadata-id: The metadata ID (0 for primary metadata, >0 for additional)
;; @param new-gaia-uri: New Gaia storage URI
;; @param new-description: New description
;; @returns: Response with success message or error code
(define-public (update-metadata (deal-id uint) (metadata-id uint) (new-gaia-uri (string-ascii 512)) (new-description (string-ascii 256)))
  (let
    (
      (current-block u0) ;; Using u0 for now
    )
    ;; Validate inputs
    (asserts! (> (len new-gaia-uri) u0) ERR-INVALID-URI)
    (asserts! (<= (len new-gaia-uri) MAX-URI-LENGTH) ERR-INVALID-URI)
    (asserts! (<= (len new-description) MAX-DESCRIPTION-LENGTH) ERR-INVALID-URI)

    (if (is-eq metadata-id u0)
      ;; Update primary metadata
      (let
        (
          (existing-metadata (unwrap! (map-get? DealMetaData deal-id) ERR-METADATA-NOT-FOUND))
        )
        ;; Verify authorization (only original uploader can update)
        (asserts! (is-eq tx-sender (get uploaded-by existing-metadata)) ERR-UNAUTHORIZED-UPDATE)

        ;; Update the metadata
        (map-set DealMetaData deal-id (merge existing-metadata {
          gaia-uri: new-gaia-uri,
          description: new-description,
          last-updated: current-block
        }))

        (ok "Primary metadata updated successfully")
      )
      ;; Update additional metadata
      (let
        (
          (existing-metadata (unwrap! (map-get? AdditionalMetadata metadata-id) ERR-METADATA-NOT-FOUND))
        )
        ;; Verify authorization (only original uploader can update)
        (asserts! (is-eq tx-sender (get uploaded-by existing-metadata)) ERR-UNAUTHORIZED-UPDATE)

        ;; Update the metadata
        (map-set AdditionalMetadata metadata-id (merge existing-metadata {
          gaia-uri: new-gaia-uri,
          description: new-description,
          last-updated: current-block
        }))

        (ok "Additional metadata updated successfully")
      )
    )
  )
)

;; read only functions
;;

;; Get the primary metadata for a deal
;; @param deal-id: The deal ID to query
;; @returns: Optional tuple with primary metadata, or none if not found
(define-read-only (get-metadata (deal-id uint))
  (map-get? DealMetaData deal-id)
)

;; Get additional metadata by metadata ID
;; @param metadata-id: The metadata ID to query
;; @returns: Optional tuple with additional metadata, or none if not found
(define-read-only (get-additional-metadata (metadata-id uint))
  (map-get? AdditionalMetadata metadata-id)
)

;; Get all additional metadata IDs for a deal
;; @param deal-id: The deal ID to query
;; @returns: List of metadata IDs for additional documents
(define-read-only (get-deal-metadata-list (deal-id uint))
  (default-to (list) (map-get? DealMetadataList deal-id))
)

;; Get all deals that a principal has uploaded metadata for
;; @param uploader: The principal to query
;; @returns: List of deal IDs the uploader has contributed to
(define-read-only (get-uploader-deals (uploader principal))
  (default-to (list) (map-get? UploaderDeals uploader))
)

;; Verify document integrity by checking hash
;; @param deal-id: The deal ID to check
;; @param doc-hash: The document hash to verify
;; @returns: True if the hash exists for this deal, false otherwise
(define-read-only (verify-document-hash (deal-id uint) (doc-hash (buff 32)))
  (is-some (map-get? DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash }))
)

;; Get metadata ID for a specific document hash
;; @param deal-id: The deal ID to check
;; @param doc-hash: The document hash to look up
;; @returns: Optional metadata ID (0 for primary, >0 for additional, none if not found)
(define-read-only (get-metadata-id-by-hash (deal-id uint) (doc-hash (buff 32)))
  (map-get? DocumentHashLookup { deal-id: deal-id, doc-hash: doc-hash })
)

;; Check if a deal has primary metadata
;; @param deal-id: The deal ID to check
;; @returns: True if primary metadata exists, false otherwise
(define-read-only (has-primary-metadata (deal-id uint))
  (is-some (map-get? DealMetaData deal-id))
)

;; Get the next metadata ID that will be assigned
;; @returns: The next available metadata ID
(define-read-only (get-next-metadata-id)
  (var-get next-metadata-id)
)

;; Get count of additional metadata for a deal
;; @param deal-id: The deal ID to count metadata for
;; @returns: Number of additional metadata records for the deal
(define-read-only (get-metadata-count (deal-id uint))
  (len (get-deal-metadata-list deal-id))
)

;; private functions
;;

;; Update the list of deals an uploader has contributed to
;; This maintains a reverse index for efficient lookup
;; @param uploader: The principal who uploaded metadata
;; @param deal-id: The deal ID they contributed to
;; @returns: True on success
(define-private (update-uploader-deals (uploader principal) (deal-id uint))
  (let
    (
      (current-deals (default-to (list) (map-get? UploaderDeals uploader)))
    )
    ;; Only add if not already in the list
    (if (is-none (index-of current-deals deal-id))
      (let
        (
          (updated-deals (unwrap! (as-max-len? (append current-deals deal-id) u1000) false))
        )
        (map-set UploaderDeals uploader updated-deals)
        true
      )
      true
    )
  )
)

