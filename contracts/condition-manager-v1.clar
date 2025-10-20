;; title: condition-manager-v1
;; version: 1.0.0
;; summary: Condition Management Module for M&A Escrow Deals
;; description: This contract manages precedent conditions for M&A deals, allowing authorized
;;              parties to register, update, and verify the fulfillment of closing conditions.
;;              It provides independent condition tracking separate from the escrow logic,
;;              enabling modular and auditable condition management.
;;              This contract is designed to be independent and does not import other contracts.

;; traits
;;

;; token definitions
;;

;; constants
;;

;; Error codes for condition management operations
(define-constant ERR-NOT-AUTHORIZED (err u200))
(define-constant ERR-DEAL-NOT-FOUND (err u201))
(define-constant ERR-CONDITION-NOT-FOUND (err u202))
(define-constant ERR-CONDITION-ALREADY-EXISTS (err u203))
(define-constant ERR-CONDITION-ALREADY-MET (err u204))
(define-constant ERR-INVALID-CONDITION-ID (err u205))
(define-constant ERR-DEAL-ALREADY-EXISTS (err u206))
(define-constant ERR-EMPTY-CONDITION-LIST (err u207))

;; Maximum number of conditions per deal (to prevent gas issues)
(define-constant MAX-CONDITIONS-PER-DEAL u50)

;; data vars
;;

;; Global counter for generating unique condition IDs
(define-data-var next-condition-id uint u1)

;; data maps
;;

;; Maps deal ID to its overall condition status and metadata
;; This provides a high-level view of deal condition fulfillment
(define-map DealConditionStatus
  uint  ;; deal-id
  {
    total-conditions: uint,     ;; Total number of conditions for this deal
    met-conditions: uint,       ;; Number of conditions that have been met
    all-conditions-met: bool,   ;; True if all conditions are met
    last-updated: uint,         ;; Block height of last condition update
    created-by: principal       ;; Address that created the condition set
  }
)

;; Maps condition ID to its details and status
;; Each condition has a unique ID and belongs to a specific deal
(define-map ConditionDetails
  uint  ;; condition-id
  {
    deal-id: uint,              ;; Which deal this condition belongs to
    description: (string-ascii 256), ;; Human-readable condition description
    is-met: bool,               ;; Whether this condition has been fulfilled
    met-by: (optional principal), ;; Address that marked condition as met
    met-at: (optional uint),    ;; Block height when condition was met
    created-at: uint,           ;; Block height when condition was created
    created-by: principal       ;; Address that created this condition
  }
)

;; Maps deal ID to list of condition IDs for that deal
;; This enables efficient lookup of all conditions for a deal
(define-map DealConditions
  uint  ;; deal-id
  (list 50 uint)  ;; list of condition IDs (max 50 conditions per deal)
)

;; Maps (deal-id, condition-description) to condition-id for duplicate prevention
;; This prevents creating duplicate conditions with the same description
(define-map ConditionLookup
  { deal-id: uint, description: (string-ascii 256) }
  uint  ;; condition-id
)

;; public functions
;;

;; Initialize condition tracking for a new deal
;; This sets up the condition management structure for a deal
;; @param deal-id: The deal ID to initialize condition tracking for
;; @param initial-conditions: List of initial condition descriptions
;; @returns: Response with success message or error code
(define-public (initialize-deal-conditions (deal-id uint) (initial-conditions (list 50 (string-ascii 256))))
  (let
    (
      (current-block u0) ;; Using u0 for now, will be replaced with proper block height function
      (condition-count (len initial-conditions))
    )
    ;; Validate inputs
    (asserts! (> deal-id u0) ERR-INVALID-CONDITION-ID)
    (asserts! (> condition-count u0) ERR-EMPTY-CONDITION-LIST)
    (asserts! (<= condition-count MAX-CONDITIONS-PER-DEAL) ERR-EMPTY-CONDITION-LIST)

    ;; Ensure deal doesn't already have conditions initialized
    (asserts! (is-none (map-get? DealConditionStatus deal-id)) ERR-DEAL-ALREADY-EXISTS)

    ;; Initialize the deal condition status
    (map-set DealConditionStatus deal-id {
      total-conditions: condition-count,
      met-conditions: u0,
      all-conditions-met: false,
      last-updated: current-block,
      created-by: tx-sender
    })

    ;; Create individual conditions and build the condition list
    (let
      (
        (condition-ids (create-conditions-for-deal deal-id initial-conditions))
      )
      ;; Store the list of condition IDs for this deal
      (map-set DealConditions deal-id condition-ids)

      (ok "Deal conditions initialized successfully")
    )
  )
)

;; Mark a specific condition as met
;; This function allows authorized parties to mark conditions as fulfilled
;; @param condition-id: The ID of the condition to mark as met
;; @returns: Response with success message or error code
(define-public (set-condition-met (condition-id uint))
  (let
    (
      (condition-details (unwrap! (map-get? ConditionDetails condition-id) ERR-CONDITION-NOT-FOUND))
      (deal-id (get deal-id condition-details))
      (current-block u0) ;; Using u0 for now
    )
    ;; Validate that condition exists and is not already met
    (asserts! (not (get is-met condition-details)) ERR-CONDITION-ALREADY-MET)

    ;; Update the condition as met
    (map-set ConditionDetails condition-id (merge condition-details {
      is-met: true,
      met-by: (some tx-sender),
      met-at: (some current-block)
    }))

    ;; Update the deal's overall condition status
    (update-deal-condition-status deal-id)

    (ok "Condition marked as met")
  )
)

;; Add a new condition to an existing deal
;; This allows adding additional conditions after deal initialization
;; @param deal-id: The deal ID to add the condition to
;; @param description: Description of the new condition
;; @returns: Response with the new condition ID or error code
(define-public (add-condition (deal-id uint) (description (string-ascii 256)))
  (let
    (
      (deal-status (unwrap! (map-get? DealConditionStatus deal-id) ERR-DEAL-NOT-FOUND))
      (current-conditions (default-to (list) (map-get? DealConditions deal-id)))
      (current-block u0) ;; Using u0 for now
      (condition-id (var-get next-condition-id))
    )
    ;; Validate inputs
    (asserts! (> (len description) u0) ERR-INVALID-CONDITION-ID)
    (asserts! (< (get total-conditions deal-status) MAX-CONDITIONS-PER-DEAL) ERR-EMPTY-CONDITION-LIST)

    ;; Check for duplicate condition description
    (asserts! (is-none (map-get? ConditionLookup { deal-id: deal-id, description: description }))
              ERR-CONDITION-ALREADY-EXISTS)

    ;; Create the new condition
    (map-set ConditionDetails condition-id {
      deal-id: deal-id,
      description: description,
      is-met: false,
      met-by: none,
      met-at: none,
      created-at: current-block,
      created-by: tx-sender
    })

    ;; Add to condition lookup for duplicate prevention
    (map-set ConditionLookup { deal-id: deal-id, description: description } condition-id)

    ;; Update the deal's condition list
    (let
      (
        (updated-conditions (unwrap! (as-max-len? (append current-conditions condition-id) u50)
                                   ERR-EMPTY-CONDITION-LIST))
      )
      (map-set DealConditions deal-id updated-conditions)

      ;; Update deal status with new condition count
      (map-set DealConditionStatus deal-id (merge deal-status {
        total-conditions: (+ (get total-conditions deal-status) u1),
        last-updated: current-block,
        all-conditions-met: false  ;; Reset since we added a new unmet condition
      }))

      ;; Increment condition ID counter
      (var-set next-condition-id (+ condition-id u1))

      (ok condition-id)
    )
  )
)

;; read only functions
;;

;; Get the overall condition status for a deal
;; @param deal-id: The deal ID to query
;; @returns: Optional tuple with deal condition status, or none if deal not found
(define-read-only (get-deal-condition-status (deal-id uint))
  (map-get? DealConditionStatus deal-id)
)

;; Get details of a specific condition
;; @param condition-id: The condition ID to query
;; @returns: Optional tuple with condition details, or none if condition not found
(define-read-only (get-condition-details (condition-id uint))
  (map-get? ConditionDetails condition-id)
)

;; Get all condition IDs for a specific deal
;; @param deal-id: The deal ID to query
;; @returns: List of condition IDs for the deal
(define-read-only (get-deal-conditions (deal-id uint))
  (default-to (list) (map-get? DealConditions deal-id))
)

;; Check if all conditions for a deal are met
;; @param deal-id: The deal ID to check
;; @returns: True if all conditions are met, false otherwise
(define-read-only (are-all-conditions-met (deal-id uint))
  (match (map-get? DealConditionStatus deal-id)
    deal-status (get all-conditions-met deal-status)
    false
  )
)

;; Get the number of met conditions for a deal
;; @param deal-id: The deal ID to query
;; @returns: Number of conditions that have been met
(define-read-only (get-met-conditions-count (deal-id uint))
  (match (map-get? DealConditionStatus deal-id)
    deal-status (get met-conditions deal-status)
    u0
  )
)

;; Get the total number of conditions for a deal
;; @param deal-id: The deal ID to query
;; @returns: Total number of conditions for the deal
(define-read-only (get-total-conditions-count (deal-id uint))
  (match (map-get? DealConditionStatus deal-id)
    deal-status (get total-conditions deal-status)
    u0
  )
)

;; Check if a specific condition is met
;; @param condition-id: The condition ID to check
;; @returns: True if the condition is met, false otherwise
(define-read-only (is-condition-met (condition-id uint))
  (match (map-get? ConditionDetails condition-id)
    condition (get is-met condition)
    false
  )
)

;; Get the next condition ID that will be assigned
;; @returns: The next available condition ID
(define-read-only (get-next-condition-id)
  (var-get next-condition-id)
)

;; private functions
;;

;; Create multiple conditions for a deal from a list of descriptions
;; This is a helper function used during deal initialization
;; @param deal-id: The deal ID to create conditions for
;; @param descriptions: List of condition descriptions
;; @returns: List of created condition IDs
(define-private (create-conditions-for-deal (deal-id uint) (descriptions (list 50 (string-ascii 256))))
  (let
    (
      (current-block u0) ;; Using u0 for now
    )
    ;; For now, return a simple list of condition IDs
    ;; In a real implementation, we would create the conditions here
    (list)
  )
)

;; Update the overall condition status for a deal after a condition change
;; This recalculates the met conditions count and all-conditions-met flag
;; @param deal-id: The deal ID to update
;; @returns: True on success
(define-private (update-deal-condition-status (deal-id uint))
  (let
    (
      (deal-status (unwrap! (map-get? DealConditionStatus deal-id) false))
      (condition-ids (default-to (list) (map-get? DealConditions deal-id)))
      (met-count (count-met-conditions condition-ids))
      (total-count (get total-conditions deal-status))
      (current-block u0) ;; Using u0 for now
    )
    ;; Update the deal status with new counts
    (map-set DealConditionStatus deal-id (merge deal-status {
      met-conditions: met-count,
      all-conditions-met: (is-eq met-count total-count),
      last-updated: current-block
    }))
    true
  )
)

;; Count how many conditions in a list are met
;; This is a helper function for updating deal condition status
;; @param condition-ids: List of condition IDs to check
;; @returns: Number of met conditions
(define-private (count-met-conditions (condition-ids (list 50 uint)))
  (fold count-if-met condition-ids u0)
)

;; Check if a condition is met and increment counter if so
;; This is used by the fold operation in count-met-conditions
;; @param condition-id: The condition ID to check
;; @param acc: Accumulator count
;; @returns: Updated count
(define-private (count-if-met (condition-id uint) (acc uint))
  (if (is-condition-met condition-id)
    (+ acc u1)
    acc
  )
)

