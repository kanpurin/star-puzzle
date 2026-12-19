import Std

namespace StarBug

abbrev Assignment := Nat → Bool
abbrev Groups := List (List Nat)
abbrev Conflicts := List (Nat × Nat)

def one (s : Assignment) (g : List Nat) : Prop :=
  (g.filter s).length = 1

def Solves (allowed : Assignment) (groups : Groups) (conflicts : Conflicts)
    (s : Assignment) : Prop :=
  (∀ p, s p = true → allowed p = true) ∧
  (∀ g ∈ groups, one s g) ∧
  (∀ e ∈ conflicts, ¬ (s e.1 = true ∧ s e.2 = true))

def inSwap (a b : List Nat) (p : Nat) : Bool :=
  a.contains p || b.contains p

def permitted (allowed : Assignment) (target p : Nat) : Bool :=
  allowed p && p != target

def replacement (a b side : List Nat) (s : Assignment) : Assignment :=
  fun p => if inSwap a b p then side.contains p else s p

def groupCheck (allowed : Assignment) (target : Nat) (a b g : List Nat) : Bool :=
  if g.any (inSwap a b) then
    decide ((g.filter a.contains).length = 1) &&
    decide ((g.filter b.contains).length = 1) &&
    g.all (fun p => !permitted allowed target p || inSwap a b p)
  else true

def conflictCheck (allowed : Assignment) (target : Nat) (a b : List Nat) (e : Nat × Nat) : Bool :=
  let p := e.1
  let q := e.2
  !(a.contains p && a.contains q) &&
  !(b.contains p && b.contains q) &&
  !(inSwap a b p && permitted allowed target q && !inSwap a b q) &&
  !(inSwap a b q && permitted allowed target p && !inSwap a b p)

def check (allowed : Assignment) (groups : Groups) (conflicts : Conflicts)
    (target : Nat) (a b : List Nat) : Bool :=
  !a.isEmpty && !b.isEmpty &&
  a.all (fun p => permitted allowed target p && !b.contains p) &&
  b.all (permitted allowed target) &&
  groups.all (groupCheck allowed target a b) &&
  conflicts.all (conflictCheck allowed target a b)

private theorem allowed_replacement {allowed : Assignment} {a b side : List Nat}
    {s : Assignment} (hs : ∀ p, s p = true → allowed p = true)
    (hside : ∀ p ∈ side, allowed p = true) :
    ∀ p, replacement a b side s p = true → allowed p = true := by
  intro p hp
  by_cases h : inSwap a b p = true
  · have hm : side.contains p = true := by simpa [replacement, h] using hp
    exact hside p (by simpa using hm)
  · exact hs p (by simpa [replacement, h] using hp)

private theorem group_replacement {allowed : Assignment} {target : Nat} {a b side g : List Nat}
    {s : Assignment} (hs : ∀ p, s p = true → allowed p = true)
    (ht : s target = false) (h : groupCheck allowed target a b g = true)
    (hside : side = a ∨ side = b) (hg : one s g) :
    one (replacement a b side s) g := by
  by_cases htouch : g.any (inSwap a b) = true
  · have hparts := h
    simp [groupCheck, htouch, Bool.and_eq_true, List.all_eq_true] at hparts
    obtain ⟨⟨ha, hb⟩, hcover⟩ := hparts
    have hfilter : g.filter (replacement a b side s) = g.filter side.contains := by
      apply List.filter_congr
      intro p hp
      by_cases hswap : inSwap a b p = true
      · simp [replacement, hswap]
      · have hn : side.contains p = false := by
          rcases hside with rfl | rfl <;> simp_all [inSwap]
        have hn' : s p = false := by
          apply Bool.eq_false_iff.mpr
          intro htrue
          have hpt : p ≠ target := by
            intro heq
            subst p
            simp [ht] at htrue
          have hc := hcover p hp
          simp [permitted, hs p htrue, hpt, hswap] at hc
        rw [replacement, ite_eq_right hswap, hn', hn]
    unfold one
    rw [hfilter]
    rcases hside with rfl | rfl <;> assumption
  · have hfilter : g.filter (replacement a b side s) = g.filter s := by
      apply List.filter_congr
      intro p hp
      have hn : inSwap a b p = false := by
        have hnot : g.any (inSwap a b) = false := Bool.eq_false_iff.mpr htouch
        exact Bool.eq_false_iff.mpr ((List.any_eq_false.mp hnot) p hp)
      simp [replacement, hn]
    unfold one at *
    rw [hfilter]
    exact hg

private theorem conflict_replacement {allowed : Assignment} {target : Nat} {a b side : List Nat}
    {s : Assignment} {e : Nat × Nat}
    (hs : ∀ p, s p = true → allowed p = true) (ht : s target = false)
    (he : ¬ (s e.1 = true ∧ s e.2 = true))
    (h : conflictCheck allowed target a b e = true)
    (hside : side = a ∨ side = b) :
    ¬ (replacement a b side s e.1 = true ∧ replacement a b side s e.2 = true) := by
  intro ⟨hp, hq⟩
  have hparts := h
  simp only [conflictCheck, Bool.and_eq_true] at hparts
  obtain ⟨⟨⟨ha, hb⟩, hcross₁⟩, hcross₂⟩ := hparts
  have permitted_of_star : ∀ p, s p = true → permitted allowed target p = true := by
    intro p htrue
    have hne : p ≠ target := by
      intro heq
      subst p
      simp [ht] at htrue
    simp [permitted, hs p htrue, hne]
  by_cases h₁ : inSwap a b e.1 = true <;> by_cases h₂ : inSwap a b e.2 = true
  · have hp' : side.contains e.1 = true := by simpa [replacement, h₁] using hp
    have hq' : side.contains e.2 = true := by simpa [replacement, h₂] using hq
    rcases hside with rfl | rfl <;> simp_all
  · have hq' : s e.2 = true := by simpa [replacement, h₂] using hq
    simp [h₁, h₂, permitted_of_star _ hq'] at hcross₁
  · have hp' : s e.1 = true := by simpa [replacement, h₁] using hp
    simp [h₁, h₂, permitted_of_star _ hp'] at hcross₂
  · exact he ⟨by simpa [replacement, h₁] using hp, by simpa [replacement, h₂] using hq⟩

/-- Removing the extra candidate makes every solution admit two distinct replacements.
    A uniquely solvable instance must therefore place a star at that candidate. -/
theorem bugPlusOne_sound {allowed : Assignment} {groups : Groups} {conflicts : Conflicts}
    {target : Nat} {a b : List Nat} {s : Assignment}
    (hcheck : check allowed groups conflicts target a b = true)
    (hsol : Solves allowed groups conflicts s)
    (hunique : ∀ other, Solves allowed groups conflicts other → other = s) :
    s target = true := by
  apply Bool.eq_true_of_ne_false
  intro ht
  simp only [check, Bool.and_eq_true, List.all_eq_true] at hcheck
  obtain ⟨⟨⟨⟨⟨han, _⟩, ha⟩, hb⟩, hg⟩, he⟩ := hcheck
  have hvalid : ∀ side, side = a ∨ side = b → Solves allowed groups conflicts (replacement a b side s) := by
    intro side hside
    have hall : ∀ p ∈ side, allowed p = true := by
      intro p hp
      rcases hside with rfl | rfl
      · have h := (ha p hp).1
        exact (Bool.and_eq_true_iff.mp h).1
      · exact (Bool.and_eq_true_iff.mp (hb p hp)).1
    exact ⟨allowed_replacement hsol.1 hall,
      fun g hmem => group_replacement hsol.1 ht (hg g hmem) hside (hsol.2.1 g hmem),
      fun e hmem => conflict_replacement hsol.1 ht (hsol.2.2 e hmem) (he e hmem) hside⟩
  have heq : replacement a b a s = replacement a b b s :=
    (hunique _ (hvalid a (Or.inl rfl))).trans (hunique _ (hvalid b (Or.inr rfl))).symm
  cases a with
  | nil => simp at han
  | cons p ps =>
    have hp : p ∈ p :: ps := by simp
    have hdisjoint := (ha p hp).2
    have hvalue := congrFun heq p
    simp [replacement, inSwap] at hvalue
    simp [hvalue] at hdisjoint

def cells (n : Nat) : List Nat := List.range (n * n)

def boardGroups (n : Nat) (regions : Array Nat) : Groups :=
  (List.range n).map (fun r => (cells n).filter (fun p => p / n == r)) ++
  (List.range n).map (fun c => (cells n).filter (fun p => p % n == c)) ++
  (List.range n).map (fun k => (cells n).filter (fun p => regions[p]?.getD n == k))

def touching (n p q : Nat) : Bool :=
  p != q && p / n <= q / n + 1 && q / n <= p / n + 1 &&
  p % n <= q % n + 1 && q % n <= p % n + 1

def boardConflicts (n : Nat) : Conflicts :=
  (cells n).flatMap (fun p => ((cells n).filter (fun q => p < q && touching n p q)).map (fun q => (p, q)))

def flatAllowed (allowed : Array Bool) : Assignment := fun p => allowed[p]?.getD false

def checkBugFlat (n : Nat) (regions : Array Nat) (allowed : Array Bool)
    (target : Nat) (a b : List Nat) : Bool :=
  check (flatAllowed allowed) (boardGroups n regions) (boardConflicts n) target a b

theorem checkBugFlat_sound {n : Nat} {regions : Array Nat} {allowed : Array Bool}
    {target : Nat} {a b : List Nat} {s : Assignment}
    (hcheck : checkBugFlat n regions allowed target a b = true)
    (hsol : Solves (flatAllowed allowed) (boardGroups n regions) (boardConflicts n) s)
    (hunique : ∀ other, Solves (flatAllowed allowed) (boardGroups n regions) (boardConflicts n) other → other = s) :
    s target = true :=
  bugPlusOne_sound hcheck hsol hunique

def pairCheck (allowed : Assignment) (groups : Groups) (target x y : Nat) : Bool :=
  groups.any (fun g =>
    let candidates := g.filter (permitted allowed target)
    candidates == [x, y] || candidates == [y, x])

private theorem pairCheck_sound {allowed : Assignment} {groups : Groups} {conflicts : Conflicts}
    {target x y : Nat} {s : Assignment} (hs : Solves allowed groups conflicts s)
    (ht : s target = false) (h : pairCheck allowed groups target x y = true) :
    s y = !s x := by
  obtain ⟨g, hg, hpair⟩ := List.any_eq_true.mp h
  have hsub : ∀ p, s p = true → permitted allowed target p = true := by
    intro p hp
    have hne : p ≠ target := by
      intro heq
      subst p
      simp [ht] at hp
    simp [permitted, hs.1 p hp, hne]
  have hone := hs.2.1 g hg
  have hfilter : (g.filter (permitted allowed target)).filter s = g.filter s := by
    rw [List.filter_filter]
    apply List.filter_congr
    intro p _
    cases hp : s p
    · simp
    · simp [hsub p hp]
  have hlen : ((g.filter (permitted allowed target)).filter s).length = 1 := by
    rw [hfilter]
    exact hone
  simp only [Bool.or_eq_true, beq_iff_eq] at hpair
  rcases hpair with heq | heq <;> rw [heq] at hlen <;>
    cases hx : s x <;> cases hy : s y <;> simp [hx, hy] at hlen ⊢

def walkCheck (allowed : Assignment) (groups : Groups) (target : Nat) : Nat → List Nat → Bool
  | _, [] => true
  | first, next :: rest => pairCheck allowed groups target first next &&
      walkCheck allowed groups target next rest

def walkEnd (first : Nat) : List Nat → Nat
  | [] => first
  | next :: rest => walkEnd next rest

def walkFlip : List Nat → Bool → Bool
  | [], value => value
  | _ :: rest, value => walkFlip rest (!value)

private theorem walk_sound {allowed : Assignment} {groups : Groups} {conflicts : Conflicts}
    {target : Nat} {s : Assignment} (hs : Solves allowed groups conflicts s)
    (ht : s target = false) (first : Nat) (path : List Nat)
    (h : walkCheck allowed groups target first path = true) :
    s (walkEnd first path) = walkFlip path (s first) := by
  induction path generalizing first with
  | nil => rfl
  | cons next rest ih =>
    obtain ⟨hpair, hrest⟩ := Bool.and_eq_true_iff.mp h
    simp only [walkEnd, walkFlip]
    rw [ih next hrest, pairCheck_sound hs ht hpair]

def edgeCheck (conflicts : Conflicts) (x y : Nat) : Bool :=
  conflicts.any (fun e => (e.1 == x && e.2 == y) || (e.1 == y && e.2 == x))

private theorem edgeCheck_sound {allowed : Assignment} {groups : Groups} {conflicts : Conflicts}
    {s : Assignment} {x y : Nat} (hs : Solves allowed groups conflicts s)
    (h : edgeCheck conflicts x y = true) :
    ¬ (s x = true ∧ s y = true) := by
  obtain ⟨e, he, hxy⟩ := List.any_eq_true.mp h
  have hn := hs.2.2 e he
  simp only [Bool.or_eq_true, Bool.and_eq_true, beq_iff_eq] at hxy
  rcases hxy with hxy | hxy <;> rcases hxy with ⟨h₁, h₂⟩ <;> simpa [h₁, h₂, and_comm] using hn

def blocked (allowed : Assignment) (groups : Groups) (conflicts : Conflicts)
    (target root : Nat) (value : Bool) (path₁ path₂ : List Nat) : Bool :=
  walkCheck allowed groups target root path₁ &&
  ((walkEnd root path₁ == root && walkFlip path₁ value != value) ||
    (walkCheck allowed groups target root path₂ &&
      edgeCheck conflicts (walkEnd root path₁) (walkEnd root path₂) &&
      walkFlip path₁ value && walkFlip path₂ value))

private theorem blocked_sound {allowed : Assignment} {groups : Groups} {conflicts : Conflicts}
    {target root : Nat} {value : Bool} {path₁ path₂ : List Nat} {s : Assignment}
    (hs : Solves allowed groups conflicts s) (ht : s target = false)
    (h : blocked allowed groups conflicts target root value path₁ path₂ = true) :
    s root ≠ value := by
  intro hv
  simp only [blocked, Bool.and_eq_true, Bool.or_eq_true, beq_iff_eq, bne_iff_ne] at h
  obtain ⟨hw, hblock⟩ := h
  have h₁ := walk_sound hs ht root path₁ hw
  rw [hv] at h₁
  rcases hblock with ⟨hend, hflip⟩ | ⟨⟨⟨hw₂, hedge⟩, hv₁⟩, hv₂⟩
  · rw [hend, hv] at h₁
    exact hflip h₁.symm
  · have h₂ := walk_sound hs ht root path₂ hw₂
    rw [hv] at h₂
    exact edgeCheck_sound hs hedge ⟨h₁.trans hv₁, h₂.trans hv₂⟩

def checkBinaryBugFlat (n : Nat) (regions : Array Nat) (allowed : Array Bool)
    (target root : Nat) (false₁ false₂ true₁ true₂ : List Nat) : Bool :=
  let groups := boardGroups n regions
  let conflicts := boardConflicts n
  let eligible := flatAllowed allowed
  blocked eligible groups conflicts target root false false₁ false₂ &&
  blocked eligible groups conflicts target root true true₁ true₂

/-- When the extra candidate is excluded, both orientations of the binary chains
    lead to contradiction. This branch of the BUG+1 argument needs no uniqueness assumption. -/
theorem checkBinaryBugFlat_sound {n : Nat} {regions : Array Nat} {allowed : Array Bool}
    {target root : Nat} {false₁ false₂ true₁ true₂ : List Nat} {s : Assignment}
    (h : checkBinaryBugFlat n regions allowed target root false₁ false₂ true₁ true₂ = true)
    (hs : Solves (flatAllowed allowed) (boardGroups n regions) (boardConflicts n) s) :
    s target = true := by
  apply Bool.eq_true_of_ne_false
  intro ht
  obtain ⟨hf, ht'⟩ := Bool.and_eq_true_iff.mp h
  have hf' := blocked_sound hs ht hf
  have ht'' := blocked_sound hs ht ht'
  cases hv : s root
  · exact hf' hv
  · exact ht'' hv

#print axioms checkBinaryBugFlat_sound

#print axioms checkBugFlat_sound

end StarBug
