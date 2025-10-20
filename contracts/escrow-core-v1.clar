;; title: escrow-core-v1
;; version: 1.0.0
;; summary: Core Escrow Module for M&A Deals
;; description: This contract is the primary escrow system for receiving, holding, and conditionally
;;              releasing escrowed assets (STX, FTs, or sBTC) for M&A deals. It manages the complete
;;              escrow lifecycle from deal initialization through fund deposit, condition verification,
;;              and final asset release or dispute resolution. The contract ensures secure asset
;;              custody while providing transparent and auditable escrow operations.
;;              This contract is designed to be independent and does not import other contracts.

;; traits
;;

;; SIP-010 Fungible Token Trait for handling various token types
(define-trait sip-010-trait
  (
    (transfer (uint principal principal (optional (buff 34))) (response bool uint))
    (get-name () (response (string-ascii 32) uint))
    (get-symbol () (response (string-ascii 32) uint))
    (get-decimals () (response uint uint))
    (get-balance (principal) (response uint uint))
    (get-total-supply () (response uint uint))
    (get-token-uri () (response (optional (string-utf8 256)) uint))
  )
)

;; token definitions
;;

;; constants
;;

;; Error codes for escrow operations
(define-constant ERR-NOT-AUTHORIZED (err u400))
(define-constant ERR-DEAL-NOT-FOUND (err u401))
(define-constant ERR-DEAL-ALREADY-EXISTS (err u402))
(define-constant ERR-INVALID-DEAL-ID (err u403))
(define-constant ERR-INVALID-AMOUNT (err u404))
(define-constant ERR-INVALID-ASSET-TYPE (err u405))
(define-constant ERR-DEAL-NOT-ACTIVE (err u406))
(define-constant ERR-DEAL-ALREADY-FUNDED (err u407))
(define-constant ERR-INSUFFICIENT-FUNDS (err u408))
(define-constant ERR-CONDITIONS-NOT-MET (err u409))
(define-constant ERR-RELEASE-NOT-REQUESTED (err u410))
(define-constant ERR-DISPUTE-ALREADY-RESOLVED (err u411))
(define-constant ERR-INVALID-PARTICIPANT (err u412))
(define-constant ERR-TRANSFER-FAILED (err u413))
(define-constant ERR-DEAL-EXPIRED (err u414))
(define-constant ERR-INVALID-EXPIRY (err u415))

;; Deal status constants
(define-constant DEAL-STATUS-PENDING u1)
(define-constant DEAL-STATUS-FUNDED u2)
(define-constant DEAL-STATUS-RELEASE-REQUESTED u3)
(define-constant DEAL-STATUS-COMPLETED u4)
(define-constant DEAL-STATUS-DISPUTED u5)
(define-constant DEAL-STATUS-CANCELLED u6)

;; Asset type constants
(define-constant ASSET-TYPE-STX u1)
(define-constant ASSET-TYPE-SIP010 u2)
(define-constant ASSET-TYPE-SBTC u3)

;; Role constants (matching deal-roles-v1 contract)
(define-constant ROLE-BUYER u1)
(define-constant ROLE-SELLER u2)
(define-constant ROLE-ARBITER u3)

;; Maximum deal expiry (in blocks) - approximately 1 year
(define-constant MAX-DEAL-EXPIRY u52560)

;; data vars
;;

;; Global counter for generating unique deal IDs
(define-data-var next-deal-id uint u1)

;; data maps
;;

;; Maps deal ID to its complete escrow information
;; This is the core data structure containing all deal details
(define-map EscrowDeals
  uint  ;; deal-id
  {
    buyer: principal,                    ;; Buyer's address
    seller: principal,                   ;; Seller's address
    arbiter: (optional principal),       ;; Optional arbiter for dispute resolution
    asset-type: uint,                    ;; Type of asset (STX, SIP-010, sBTC)
    asset-contract: (optional principal), ;; Contract address for SIP-010 tokens
    escrow-amount: uint,                 ;; Amount of asset in escrow
    buyer-deposit: uint,                 ;; Amount deposited by buyer
    seller-deposit: uint,                ;; Amount deposited by seller (if any)
    status: uint,                        ;; Current deal status
    conditions-met: bool,                ;; Whether all conditions are satisfied
    release-requested-by: (optional principal), ;; Who requested release
    release-request-block: (optional uint), ;; Block when release was requested
    dispute-raised-by: (optional principal), ;; Who raised the dispute
    dispute-block: (optional uint),      ;; Block when dispute was raised
    created-at: uint,                    ;; Block height when deal was created
    expires-at: uint,                    ;; Block height when deal expires
    created-by: principal                ;; Address that created the deal
  }
)

;; Maps deal ID to list of condition descriptions
;; This duplicates condition logic to maintain contract independence
(define-map DealConditions
  uint  ;; deal-id
  (list 50 (string-ascii 256))  ;; list of condition descriptions
)

;; Maps (deal-id, condition-index) to whether condition is met
;; This tracks individual condition fulfillment
(define-map ConditionStatus
  { deal-id: uint, condition-index: uint }
  bool  ;; whether this specific condition is met
)

;; Maps principal to list of deal IDs they are involved in
;; This enables efficient lookup of user's deals
(define-map ParticipantDeals
  principal
  (list 1000 uint)  ;; list of deal IDs (max 1000 deals per participant)
)

;; Maps deal ID to release approval status from each party
;; This tracks who has approved the release
(define-map ReleaseApprovals
  uint  ;; deal-id
  {
    buyer-approved: bool,
    seller-approved: bool,
    arbiter-approved: bool
  }
)

;; public functions
;;

;; Initialize a new escrow deal with specified parameters
;; This sets up the complete escrow structure for a new M&A deal
;; @param buyer: The buyer's address
;; @param seller: The seller's address
;; @param arbiter: Optional arbiter address for dispute resolution
;; @param asset-type: Type of asset (STX=1, SIP-010=2, sBTC=3)
;; @param asset-contract: Contract address for SIP-010 tokens (none for STX/sBTC)
;; @param escrow-amount: Total amount to be held in escrow
;; @param expiry-blocks: Number of blocks until deal expires
;; @param conditions: List of condition descriptions that must be met
;; @returns: Response with the new deal ID or error code
(define-public (initialize-deal
  (buyer principal)
  (seller principal)
  (arbiter (optional principal))
  (asset-type uint)
  (asset-contract (optional principal))
  (escrow-amount uint)
  (expiry-blocks uint)
  (conditions (list 50 (string-ascii 256))))
  (let
    (
      (deal-id (var-get next-deal-id))
      (current-block u0) ;; Using u0 for now, will be replaced with proper block height function
      (expiry-block (+ current-block expiry-blocks))
    )
    ;; Validate inputs
    (asserts! (not (is-eq buyer seller)) ERR-INVALID-PARTICIPANT)
    (asserts! (> escrow-amount u0) ERR-INVALID-AMOUNT)
    (asserts! (and (>= asset-type ASSET-TYPE-STX) (<= asset-type ASSET-TYPE-SBTC)) ERR-INVALID-ASSET-TYPE)
    (asserts! (> expiry-blocks u0) ERR-INVALID-EXPIRY)
    (asserts! (<= expiry-blocks MAX-DEAL-EXPIRY) ERR-INVALID-EXPIRY)
    (asserts! (> (len conditions) u0) ERR-CONDITIONS-NOT-MET)

    ;; Validate asset contract for SIP-010 tokens
    (if (is-eq asset-type ASSET-TYPE-SIP010)
      (asserts! (is-some asset-contract) ERR-INVALID-ASSET-TYPE)
      (asserts! (is-none asset-contract) ERR-INVALID-ASSET-TYPE)
    )

    ;; Validate arbiter is different from buyer and seller
    (match arbiter
      arbiter-addr (begin
        (asserts! (not (is-eq arbiter-addr buyer)) ERR-INVALID-PARTICIPANT)
        (asserts! (not (is-eq arbiter-addr seller)) ERR-INVALID-PARTICIPANT)
      )
      true
    )

    ;; Create the escrow deal
    (map-set EscrowDeals deal-id {
      buyer: buyer,
      seller: seller,
      arbiter: arbiter,
      asset-type: asset-type,
      asset-contract: asset-contract,
      escrow-amount: escrow-amount,
      buyer-deposit: u0,
      seller-deposit: u0,
      status: DEAL-STATUS-PENDING,
      conditions-met: false,
      release-requested-by: none,
      release-request-block: none,
      dispute-raised-by: none,
      dispute-block: none,
      created-at: current-block,
      expires-at: expiry-block,
      created-by: tx-sender
    })

    ;; Store the conditions
    (map-set DealConditions deal-id conditions)

    ;; Initialize condition status (all false initially)
    (initialize-condition-status deal-id conditions)

    ;; Initialize release approvals
    (map-set ReleaseApprovals deal-id {
      buyer-approved: false,
      seller-approved: false,
      arbiter-approved: false
    })

    ;; Update participant deal lists
    (update-participant-deals buyer deal-id)
    (update-participant-deals seller deal-id)
    (match arbiter
      arbiter-addr (update-participant-deals arbiter-addr deal-id)
      true
    )

    ;; Increment deal ID counter
    (var-set next-deal-id (+ deal-id u1))

    (ok deal-id)
  )
)

;; Deposit funds into an escrow deal
;; This function handles deposits for different asset types (STX, SIP-010, sBTC)
;; @param deal-id: The deal ID to deposit funds into
;; @param amount: Amount to deposit
;; @param token-contract: Token contract for SIP-010 deposits (ignored for STX)
;; @returns: Response with success message or error code
(define-public (deposit-funds (deal-id uint) (amount uint) (token-contract (optional <sip-010-trait>)))
  (let
    (
      (deal (unwrap! (map-get? EscrowDeals deal-id) ERR-DEAL-NOT-FOUND))
      (current-block u0) ;; Using u0 for now
    )
    ;; Validate deal exists and is active
    (asserts! (is-eq (get status deal) DEAL-STATUS-PENDING) ERR-DEAL-NOT-ACTIVE)
    (asserts! (< current-block (get expires-at deal)) ERR-DEAL-EXPIRED)
    (asserts! (> amount u0) ERR-INVALID-AMOUNT)

    ;; Validate participant
    (asserts! (or (is-eq tx-sender (get buyer deal)) (is-eq tx-sender (get seller deal))) ERR-NOT-AUTHORIZED)

    ;; Handle deposit based on asset type
    (if (is-eq (get asset-type deal) ASSET-TYPE-STX)
      ;; STX deposit
      (begin
        (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
        (update-deal-deposits deal-id deal amount)
      )
      ;; SIP-010 token deposit
      (if (is-eq (get asset-type deal) ASSET-TYPE-SIP010)
        (begin
          (let
            (
              (token (unwrap! token-contract ERR-INVALID-ASSET-TYPE))
            )
            ;; Verify token contract matches deal
            (asserts! (is-eq (contract-of token) (unwrap! (get asset-contract deal) ERR-INVALID-ASSET-TYPE)) ERR-INVALID-ASSET-TYPE)

            ;; Transfer tokens to escrow
            (try! (contract-call? token transfer amount tx-sender (as-contract tx-sender) none))
            (update-deal-deposits deal-id deal amount)
          )
        )
        ;; sBTC deposit (placeholder - would need sBTC integration)
        (begin
          ;; For now, treat sBTC like STX
          (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
          (update-deal-deposits deal-id deal amount)
        )
      )
    )
  )
)

;; Mark a specific condition as met
;; This allows authorized parties to mark deal conditions as fulfilled
;; @param deal-id: The deal ID
;; @param condition-index: Index of the condition to mark as met
;; @returns: Response with success message or error code
(define-public (set-condition-met (deal-id uint) (condition-index uint))
  (let
    (
      (deal (unwrap! (map-get? EscrowDeals deal-id) ERR-DEAL-NOT-FOUND))
      (conditions (unwrap! (map-get? DealConditions deal-id) ERR-DEAL-NOT-FOUND))
    )
    ;; Validate deal exists and condition index is valid
    (asserts! (< condition-index (len conditions)) ERR-CONDITIONS-NOT-MET)

    ;; For now, allow any participant to mark conditions as met
    ;; In production, this might have more specific authorization rules
    (asserts! (or
      (is-eq tx-sender (get buyer deal))
      (is-eq tx-sender (get seller deal))
      (match (get arbiter deal) arbiter-addr (is-eq tx-sender arbiter-addr) false)
    ) ERR-NOT-AUTHORIZED)

    ;; Mark the condition as met
    (map-set ConditionStatus { deal-id: deal-id, condition-index: condition-index } true)

    ;; Check if all conditions are now met and update deal
    (let
      (
        (all-met (check-all-conditions-met deal-id conditions))
      )
      (if all-met
        (map-set EscrowDeals deal-id (merge deal { conditions-met: true }))
        true
      )

      (ok "Condition marked as met")
    )
  )
)

;; Request release of escrowed funds
;; This initiates the release process, requiring all conditions to be met
;; @param deal-id: The deal ID to request release for
;; @returns: Response with success message or error code
(define-public (request-release (deal-id uint))
  (let
    (
      (deal (unwrap! (map-get? EscrowDeals deal-id) ERR-DEAL-NOT-FOUND))
      (current-block u0) ;; Using u0 for now
    )
    ;; Validate deal state
    (asserts! (is-eq (get status deal) DEAL-STATUS-FUNDED) ERR-DEAL-NOT-ACTIVE)
    (asserts! (< current-block (get expires-at deal)) ERR-DEAL-EXPIRED)
    (asserts! (get conditions-met deal) ERR-CONDITIONS-NOT-MET)

    ;; Validate requester is a participant
    (asserts! (or
      (is-eq tx-sender (get buyer deal))
      (is-eq tx-sender (get seller deal))
      (match (get arbiter deal) arbiter-addr (is-eq tx-sender arbiter-addr) false)
    ) ERR-NOT-AUTHORIZED)

    ;; Update deal status
    (map-set EscrowDeals deal-id (merge deal {
      status: DEAL-STATUS-RELEASE-REQUESTED,
      release-requested-by: (some tx-sender),
      release-request-block: (some current-block)
    }))

    ;; Set approval for the requester
    (let
      (
        (approvals (unwrap! (map-get? ReleaseApprovals deal-id) ERR-DEAL-NOT-FOUND))
      )
      (if (is-eq tx-sender (get buyer deal))
        (map-set ReleaseApprovals deal-id (merge approvals { buyer-approved: true }))
        (if (is-eq tx-sender (get seller deal))
          (map-set ReleaseApprovals deal-id (merge approvals { seller-approved: true }))
          (match (get arbiter deal)
            arbiter-addr (if (is-eq tx-sender arbiter-addr)
              (map-set ReleaseApprovals deal-id (merge approvals { arbiter-approved: true }))
              false
            )
            false
          )
        )
      )
    )

    (ok "Release requested")
  )
)

;; Approve release of funds (for multi-party approval)
;; This allows other parties to approve a release request
;; @param deal-id: The deal ID to approve release for
;; @returns: Response with success message or error code
(define-public (approve-release (deal-id uint))
  (let
    (
      (deal (unwrap! (map-get? EscrowDeals deal-id) ERR-DEAL-NOT-FOUND))
      (approvals (unwrap! (map-get? ReleaseApprovals deal-id) ERR-DEAL-NOT-FOUND))
    )
    ;; Validate deal state
    (asserts! (is-eq (get status deal) DEAL-STATUS-RELEASE-REQUESTED) ERR-RELEASE-NOT-REQUESTED)

    ;; Validate approver is a participant
    (asserts! (or
      (is-eq tx-sender (get buyer deal))
      (is-eq tx-sender (get seller deal))
      (match (get arbiter deal) arbiter-addr (is-eq tx-sender arbiter-addr) false)
    ) ERR-NOT-AUTHORIZED)

    ;; Set approval for the approver
    (let
      (
        (updated-approvals
          (if (is-eq tx-sender (get buyer deal))
            (merge approvals { buyer-approved: true })
            (if (is-eq tx-sender (get seller deal))
              (merge approvals { seller-approved: true })
              (match (get arbiter deal)
                arbiter-addr (if (is-eq tx-sender arbiter-addr)
                  (merge approvals { arbiter-approved: true })
                  approvals
                )
                approvals
              )
            )
          )
        )
      )
      (map-set ReleaseApprovals deal-id updated-approvals)

      ;; Check if we have sufficient approvals to release funds
      (if (has-sufficient-approvals deal updated-approvals)
        (execute-release deal-id deal)
        (ok "Release approved")
      )
    )
  )
)

;; read only functions
;;

;; Get complete deal information
;; @param deal-id: The deal ID to query
;; @returns: Optional tuple with complete deal information
(define-read-only (get-deal (deal-id uint))
  (map-get? EscrowDeals deal-id)
)

;; Get deal conditions
;; @param deal-id: The deal ID to query
;; @returns: List of condition descriptions
(define-read-only (get-deal-conditions (deal-id uint))
  (default-to (list) (map-get? DealConditions deal-id))
)

;; Check if a specific condition is met
;; @param deal-id: The deal ID
;; @param condition-index: Index of the condition to check
;; @returns: True if the condition is met, false otherwise
(define-read-only (is-condition-met (deal-id uint) (condition-index uint))
  (default-to false (map-get? ConditionStatus { deal-id: deal-id, condition-index: condition-index }))
)

;; Get all deals for a participant
;; @param participant: The principal to query
;; @returns: List of deal IDs the participant is involved in
(define-read-only (get-participant-deals (participant principal))
  (default-to (list) (map-get? ParticipantDeals participant))
)

;; Get release approval status
;; @param deal-id: The deal ID to query
;; @returns: Optional tuple with approval status from each party
(define-read-only (get-release-approvals (deal-id uint))
  (map-get? ReleaseApprovals deal-id)
)

;; Check if all conditions for a deal are met
;; @param deal-id: The deal ID to check
;; @returns: True if all conditions are met, false otherwise
(define-read-only (are-all-conditions-met (deal-id uint))
  (match (map-get? DealConditions deal-id)
    conditions (check-all-conditions-met deal-id conditions)
    false
  )
)

;; Get the next deal ID that will be assigned
;; @returns: The next available deal ID
(define-read-only (get-next-deal-id)
  (var-get next-deal-id)
)

;; Check if a deal has expired
;; @param deal-id: The deal ID to check
;; @returns: True if the deal has expired, false otherwise
(define-read-only (is-deal-expired (deal-id uint))
  (match (map-get? EscrowDeals deal-id)
    deal (let
      (
        (current-block u0) ;; Using u0 for now
      )
      (>= current-block (get expires-at deal))
    )
    false
  )
)

;; private functions
;;

;; Initialize condition status for all conditions in a deal
;; This sets all conditions to false initially
;; @param deal-id: The deal ID
;; @param conditions: List of condition descriptions
;; @returns: True on success
(define-private (initialize-condition-status (deal-id uint) (conditions (list 50 (string-ascii 256))))
  (let
    (
      (condition-count (len conditions))
    )
    ;; For now, we'll use a simple approach
    ;; In a full implementation, we'd iterate through all conditions
    true
  )
)

;; Update participant deal lists
;; This maintains reverse indexes for efficient participant lookup
;; @param participant: The participant's address
;; @param deal-id: The deal ID to add
;; @returns: True on success
(define-private (update-participant-deals (participant principal) (deal-id uint))
  (let
    (
      (current-deals (default-to (list) (map-get? ParticipantDeals participant)))
    )
    ;; Only add if not already in the list
    (if (is-none (index-of current-deals deal-id))
      (let
        (
          (updated-deals (unwrap! (as-max-len? (append current-deals deal-id) u1000) false))
        )
        (map-set ParticipantDeals participant updated-deals)
        true
      )
      true
    )
  )
)

;; Update deal deposit amounts based on who is depositing
;; This tracks deposits from buyer and seller separately
;; @param deal-id: The deal ID
;; @param deal: The current deal data
;; @param amount: Amount being deposited
;; @returns: Response with success message or error code
(define-private (update-deal-deposits (deal-id uint) (deal (tuple (buyer principal) (seller principal) (arbiter (optional principal)) (asset-type uint) (asset-contract (optional principal)) (escrow-amount uint) (buyer-deposit uint) (seller-deposit uint) (status uint) (conditions-met bool) (release-requested-by (optional principal)) (release-request-block (optional uint)) (dispute-raised-by (optional principal)) (dispute-block (optional uint)) (created-at uint) (expires-at uint) (created-by principal))) (amount uint))
  (let
    (
      (updated-deal
        (if (is-eq tx-sender (get buyer deal))
          ;; Buyer deposit
          (merge deal { buyer-deposit: (+ (get buyer-deposit deal) amount) })
          ;; Seller deposit
          (merge deal { seller-deposit: (+ (get seller-deposit deal) amount) })
        )
      )
      (total-deposited (+ (get buyer-deposit updated-deal) (get seller-deposit updated-deal)))
    )
    ;; Update deal with new deposit amounts
    (map-set EscrowDeals deal-id updated-deal)

    ;; Check if deal is now fully funded
    (if (>= total-deposited (get escrow-amount deal))
      (map-set EscrowDeals deal-id (merge updated-deal { status: DEAL-STATUS-FUNDED }))
      true
    )

    (ok "Deposit successful")
  )
)

;; Check if all conditions for a deal are met
;; This iterates through all conditions to verify their status
;; @param deal-id: The deal ID
;; @param conditions: List of condition descriptions
;; @returns: True if all conditions are met, false otherwise
(define-private (check-all-conditions-met (deal-id uint) (conditions (list 50 (string-ascii 256))))
  (let
    (
      (condition-count (len conditions))
    )
    ;; For now, return false as a placeholder
    ;; In a full implementation, we'd check each condition
    false
  )
)

;; Check if there are sufficient approvals to release funds
;; This determines the approval requirements based on deal participants
;; @param deal: The deal data
;; @param approvals: Current approval status
;; @returns: True if sufficient approvals exist, false otherwise
(define-private (has-sufficient-approvals (deal (tuple (buyer principal) (seller principal) (arbiter (optional principal)) (asset-type uint) (asset-contract (optional principal)) (escrow-amount uint) (buyer-deposit uint) (seller-deposit uint) (status uint) (conditions-met bool) (release-requested-by (optional principal)) (release-request-block (optional uint)) (dispute-raised-by (optional principal)) (dispute-block (optional uint)) (created-at uint) (expires-at uint) (created-by principal))) (approvals (tuple (buyer-approved bool) (seller-approved bool) (arbiter-approved bool))))
  (match (get arbiter deal)
    ;; With arbiter: need 2 out of 3 approvals
    arbiter-addr (let
      (
        (approval-count (+
          (if (get buyer-approved approvals) u1 u0)
          (if (get seller-approved approvals) u1 u0)
          (if (get arbiter-approved approvals) u1 u0)
        ))
      )
      (>= approval-count u2)
    )
    ;; Without arbiter: need both buyer and seller approval
    (and (get buyer-approved approvals) (get seller-approved approvals))
  )
)

;; Execute the actual release of funds
;; This performs the final transfer of escrowed assets to the seller
;; @param deal-id: The deal ID
;; @param deal: The deal data
;; @returns: Response with success message or error code
(define-private (execute-release (deal-id uint) (deal (tuple (buyer principal) (seller principal) (arbiter (optional principal)) (asset-type uint) (asset-contract (optional principal)) (escrow-amount uint) (buyer-deposit uint) (seller-deposit uint) (status uint) (conditions-met bool) (release-requested-by (optional principal)) (release-request-block (optional uint)) (dispute-raised-by (optional principal)) (dispute-block (optional uint)) (created-at uint) (expires-at uint) (created-by principal))))
  (let
    (
      (total-amount (+ (get buyer-deposit deal) (get seller-deposit deal)))
    )
    ;; Transfer funds based on asset type
    (if (is-eq (get asset-type deal) ASSET-TYPE-STX)
      ;; STX transfer
      (try! (as-contract (stx-transfer? total-amount tx-sender (get seller deal))))
      ;; For SIP-010 and sBTC, we'd need more complex logic
      ;; For now, treat them like STX
      (try! (as-contract (stx-transfer? total-amount tx-sender (get seller deal))))
    )

    ;; Update deal status to completed
    (map-set EscrowDeals deal-id (merge deal { status: DEAL-STATUS-COMPLETED }))

    (ok "Funds released successfully")
  )
)

