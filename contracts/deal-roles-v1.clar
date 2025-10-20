;; title: deal-roles-v1
;; version: 1.0.0
;; summary: Role & Access Management Module for M&A Escrow Deals
;; description: This contract manages role assignments and access control for M&A escrow deals.
;;              It handles address registration for Buyer, Seller, and Arbiter roles, ensuring
;;              only authorized addresses can trigger specific functions in the escrow system.
;;              This contract is designed to be independent and does not import other contracts.

;; traits
;;

;; token definitions
;;

;; constants
;;

;; Error codes for role management operations
(define-constant ERR-NOT-AUTHORIZED (err u100))
(define-constant ERR-DEAL-NOT-FOUND (err u101))
(define-constant ERR-DEAL-ALREADY-EXISTS (err u102))
(define-constant ERR-INVALID-ROLE (err u103))
(define-constant ERR-SAME-ADDRESS-MULTIPLE-ROLES (err u104))
(define-constant ERR-INVALID-DEAL-ID (err u105))

;; Role constants for validation
(define-constant ROLE-BUYER u1)
(define-constant ROLE-SELLER u2)
(define-constant ROLE-ARBITER u3)

;; data vars
;;

;; Global counter for generating unique deal IDs
(define-data-var next-deal-id uint u1)

;; data maps
;;

;; Maps deal ID to the role assignments for that deal
;; Each deal has exactly one buyer, one seller, and optionally one arbiter
(define-map DealRoles
  uint  ;; deal-id
  {
    buyer: principal,           ;; Address of the buyer (deal initiator)
    seller: principal,          ;; Address of the seller (asset provider)
    arbiter: (optional principal), ;; Optional arbiter for dispute resolution
    created-at: uint,           ;; Block height when roles were registered
    created-by: principal       ;; Address that created the role assignment
  }
)

;; Maps principal to list of deal IDs where they have a role
;; This enables efficient lookup of all deals for a given address
(define-map AddressToDealIds
  principal  ;; address
  (list 100 uint)  ;; list of deal IDs (max 100 deals per address)
)

;; Maps (deal-id, principal) to role type for quick role verification
;; This enables O(1) role checking for authorization
(define-map DealAddressToRole
  { deal-id: uint, address: principal }
  uint  ;; role type (ROLE-BUYER, ROLE-SELLER, or ROLE-ARBITER)
)

;; public functions
;;

;; Register role assignments for a new M&A deal
;; This function creates the role structure for a deal and assigns the buyer, seller, and optional arbiter
;; @param buyer: Principal address of the buyer (deal initiator)
;; @param seller: Principal address of the seller (asset provider)
;; @param arbiter: Optional principal address of the arbiter for dispute resolution
;; @returns: Response with the new deal ID on success, or error code on failure
(define-public (register-deal-roles (buyer principal) (seller principal) (arbiter (optional principal)))
  (let
    (
      (deal-id (var-get next-deal-id))
      (current-block u0) ;; Using u0 for now, will be replaced with proper block height function
    )
    ;; Validate that buyer and seller are different addresses
    (asserts! (not (is-eq buyer seller)) ERR-SAME-ADDRESS-MULTIPLE-ROLES)

    ;; Validate that arbiter (if provided) is different from buyer and seller
    (match arbiter
      arbiter-addr (begin
        (asserts! (not (is-eq buyer arbiter-addr)) ERR-SAME-ADDRESS-MULTIPLE-ROLES)
        (asserts! (not (is-eq seller arbiter-addr)) ERR-SAME-ADDRESS-MULTIPLE-ROLES)
      )
      true ;; No arbiter provided, validation passes
    )

    ;; Ensure deal doesn't already exist (should never happen with auto-increment, but safety check)
    (asserts! (is-none (map-get? DealRoles deal-id)) ERR-DEAL-ALREADY-EXISTS)

    ;; Create the role assignment record
    (map-set DealRoles deal-id {
      buyer: buyer,
      seller: seller,
      arbiter: arbiter,
      created-at: current-block,
      created-by: tx-sender
    })

    ;; Set individual role mappings for quick lookup
    (map-set DealAddressToRole { deal-id: deal-id, address: buyer } ROLE-BUYER)
    (map-set DealAddressToRole { deal-id: deal-id, address: seller } ROLE-SELLER)

    ;; Set arbiter role if provided
    (match arbiter
      arbiter-addr (map-set DealAddressToRole { deal-id: deal-id, address: arbiter-addr } ROLE-ARBITER)
      true
    )

    ;; Update address-to-deal mappings for efficient reverse lookup
    (update-address-deal-list buyer deal-id)
    (update-address-deal-list seller deal-id)
    (match arbiter
      arbiter-addr (update-address-deal-list arbiter-addr deal-id)
      true
    )

    ;; Increment the deal ID counter for next deal
    (var-set next-deal-id (+ deal-id u1))

    ;; Return the new deal ID
    (ok deal-id)
  )
)

;; Verify if an address has a specific role for a given deal
;; This is the primary authorization function used by other contracts
;; @param deal-id: The deal ID to check
;; @param address: The principal address to verify
;; @param expected-role: The role to verify (ROLE-BUYER, ROLE-SELLER, or ROLE-ARBITER)
;; @returns: Response with true if authorized, false if not, or error if deal not found
(define-public (verify-role-authorization (deal-id uint) (address principal) (expected-role uint))
  (begin
    ;; Validate that the deal exists
    (asserts! (is-some (map-get? DealRoles deal-id)) ERR-DEAL-NOT-FOUND)

    ;; Validate that the expected role is valid
    (asserts! (or (is-eq expected-role ROLE-BUYER)
                  (is-eq expected-role ROLE-SELLER)
                  (is-eq expected-role ROLE-ARBITER)) ERR-INVALID-ROLE)

    ;; Check if the address has the expected role for this deal
    (match (map-get? DealAddressToRole { deal-id: deal-id, address: address })
      actual-role (ok (is-eq actual-role expected-role))
      (ok false) ;; Address has no role in this deal
    )
  )
)

;; read only functions
;;

;; Get the complete role assignment information for a deal
;; @param deal-id: The deal ID to query
;; @returns: Optional tuple with all role information, or none if deal not found
(define-read-only (get-deal-roles (deal-id uint))
  (map-get? DealRoles deal-id)
)

;; Get the role of a specific address for a given deal
;; @param deal-id: The deal ID to query
;; @param address: The principal address to check
;; @returns: Optional role type, or none if address has no role in the deal
(define-read-only (get-address-role (deal-id uint) (address principal))
  (map-get? DealAddressToRole { deal-id: deal-id, address: address })
)

;; Get all deal IDs where an address has any role
;; @param address: The principal address to query
;; @returns: List of deal IDs where the address participates
(define-read-only (get-deals-for-address (address principal))
  (default-to (list) (map-get? AddressToDealIds address))
)

;; Get the next deal ID that will be assigned
;; @returns: The next available deal ID
(define-read-only (get-next-deal-id)
  (var-get next-deal-id)
)

;; Check if an address is the buyer for a specific deal
;; @param deal-id: The deal ID to check
;; @param address: The principal address to verify
;; @returns: True if the address is the buyer, false otherwise
(define-read-only (is-buyer (deal-id uint) (address principal))
  (match (map-get? DealAddressToRole { deal-id: deal-id, address: address })
    role (is-eq role ROLE-BUYER)
    false
  )
)

;; Check if an address is the seller for a specific deal
;; @param deal-id: The deal ID to check
;; @param address: The principal address to verify
;; @returns: True if the address is the seller, false otherwise
(define-read-only (is-seller (deal-id uint) (address principal))
  (match (map-get? DealAddressToRole { deal-id: deal-id, address: address })
    role (is-eq role ROLE-SELLER)
    false
  )
)

;; Check if an address is the arbiter for a specific deal
;; @param deal-id: The deal ID to check
;; @param address: The principal address to verify
;; @returns: True if the address is the arbiter, false otherwise
(define-read-only (is-arbiter (deal-id uint) (address principal))
  (match (map-get? DealAddressToRole { deal-id: deal-id, address: address })
    role (is-eq role ROLE-ARBITER)
    false
  )
)

;; private functions
;;

;; Update the address-to-deal-list mapping by adding a new deal ID
;; This maintains the reverse lookup capability for efficient queries
;; @param address: The principal address to update
;; @param deal-id: The deal ID to add to the address's list
;; @returns: True on success
(define-private (update-address-deal-list (address principal) (deal-id uint))
  (let
    (
      (current-list (default-to (list) (map-get? AddressToDealIds address)))
      (new-list (unwrap! (as-max-len? (append current-list deal-id) u100) false))
    )
    (map-set AddressToDealIds address new-list)
    true
  )
)
