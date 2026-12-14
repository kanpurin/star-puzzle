import Std

namespace StarExact

abbrev Cell := Nat × Nat
abbrev Regions := Cell → Nat
abbrev Allowed := Cell → Bool

def Fits (region : Regions) (p q : Cell) : Prop :=
  p.2 ≠ q.2 ∧ region p ≠ region q ∧
  (p.1 + 1 < q.1 ∨ q.1 + 1 < p.1 ∨ p.2 + 1 < q.2 ∨ q.2 + 1 < p.2)

instance (region : Regions) (p q : Cell) : Decidable (Fits region p q) := by
  unfold Fits
  infer_instance

/-- `tail` places one permitted star in each remaining row, with no conflicts. -/
def ValidExtension (n : Nat) (region : Regions) (allowed : Allowed)
    (rows : List Nat) (past tail : List Cell) : Prop :=
  tail.map Prod.fst = rows ∧
  (∀ q ∈ tail, q.2 < n ∧ allowed q = true) ∧
  tail.Pairwise (Fits region) ∧
  (∀ p ∈ past, ∀ q ∈ tail, Fits region p q)

def Valid (n : Nat) (region : Regions) (allowed : Allowed) (solution : List Cell) : Prop :=
  ValidExtension n region allowed (List.range n) [] solution

private def pick {α β : Type} (f : α → Option β) : List α → Option β
  | [] => none
  | x :: xs => match f x with
    | some y => some y
    | none => pick f xs

private theorem pick_sound {α β : Type} {f : α → Option β} {xs : List α} {y : β}
    (h : pick f xs = some y) : ∃ x ∈ xs, f x = some y := by
  induction xs with
  | nil => simp [pick] at h
  | cons x xs ih =>
    cases hf : f x with
    | none =>
      obtain ⟨z, hz, hval⟩ := ih (by simpa [pick, hf] using h)
      exact ⟨z, List.mem_cons_of_mem _ hz, hval⟩
    | some z =>
      exact ⟨x, List.mem_cons_self, by simpa [pick, hf] using h⟩

private theorem pick_complete {α β : Type} {f : α → Option β} {xs : List α} {x : α} {y : β}
    (hx : x ∈ xs) (hy : f x = some y) : ∃ z, pick f xs = some z := by
  induction xs with
  | nil => simp at hx
  | cons a xs ih =>
    cases hf : f a with
    | some z => exact ⟨z, by simp [pick, hf]⟩
    | none =>
      rcases List.mem_cons.mp hx with heq | hin
      · subst a
        simp [hf] at hy
      · obtain ⟨z, hz⟩ := ih hin
        exact ⟨z, by simpa [pick, hf] using hz⟩

private def permitted (region : Regions) (allowed : Allowed) (past : List Cell) (q : Cell) : Bool :=
  allowed q && past.all (fun p => decide (Fits region p q))

private theorem permitted_iff (region : Regions) (allowed : Allowed) (past : List Cell) (q : Cell) :
    permitted region allowed past q = true ↔ allowed q = true ∧ ∀ p ∈ past, Fits region p q := by
  simp [permitted, List.all_eq_true]

private def search (n : Nat) (region : Regions) (allowed : Allowed) (accept : List Cell → Bool) :
    List Nat → List Cell → Option (List Cell)
  | [], past => if accept past then some past else none
  | r :: rows, past => pick (fun c =>
      if permitted region allowed past (r, c) then search n region allowed accept rows (past ++ [(r, c)])
      else none) (List.range n)

private theorem extension_cons {n : Nat} {region : Regions} {allowed : Allowed} {rows : List Nat}
    {past tail : List Cell} {r c : Nat} :
    ValidExtension n region allowed (r :: rows) past ((r, c) :: tail) ↔
      c < n ∧ permitted region allowed past (r, c) = true ∧
        ValidExtension n region allowed rows (past ++ [(r, c)]) tail := by
  constructor
  · rintro ⟨hrows, hallowed, hpairs, hpast⟩
    obtain ⟨hbound, hmark⟩ := hallowed (r, c) List.mem_cons_self
    obtain ⟨hnew, htail⟩ := List.pairwise_cons.mp hpairs
    refine ⟨hbound, (permitted_iff ..).2 ⟨hmark, fun p hp => hpast p hp (r, c) List.mem_cons_self⟩,
      ?_, fun q hq => hallowed q (List.mem_cons_of_mem _ hq), htail, ?_⟩
    · simpa using hrows
    · intro p hp q hq
      rcases List.mem_append.mp hp with hin | hlast
      · exact hpast p hin q (List.mem_cons_of_mem _ hq)
      · have heq : p = (r, c) := by simpa using hlast
        subst p
        exact hnew q hq
  · rintro ⟨hbound, hpermit, hrows, hallowed, hpairs, hpast⟩
    obtain ⟨hmark, hprevious⟩ := (permitted_iff ..).1 hpermit
    refine ⟨?_, ?_, List.pairwise_cons.mpr ⟨?_, hpairs⟩, ?_⟩
    · simp [hrows]
    · intro q hq
      rcases List.mem_cons.mp hq with rfl | hin
      · exact ⟨hbound, hmark⟩
      · exact hallowed q hin
    · intro q hq
      exact hpast (r, c) (List.mem_append_right _ (by simp)) q hq
    · intro p hp q hq
      rcases List.mem_cons.mp hq with rfl | hin
      · exact hprevious p hp
      · exact hpast p (List.mem_append_left _ hp) q hin

private theorem search_sound {n : Nat} {region : Regions} {allowed : Allowed}
    {accept : List Cell → Bool} {rows : List Nat} {past answer : List Cell}
    (h : search n region allowed accept rows past = some answer) :
    ∃ tail, ValidExtension n region allowed rows past tail ∧ answer = past ++ tail ∧ accept answer = true := by
  induction rows generalizing past with
  | nil =>
    by_cases hp : accept past = true
    · have heq : past = answer := by simpa [search, hp] using h
      subst answer
      exact ⟨[], by simp [ValidExtension], by simp, hp⟩
    · simp [search, hp] at h
  | cons r rows ih =>
    rw [search] at h
    obtain ⟨c, hc, hf⟩ := pick_sound h
    by_cases hp : permitted region allowed past (r, c) = true
    · obtain ⟨tail, hvalid, heq, haccept⟩ := ih (by simpa [hp] using hf)
      exact ⟨(r, c) :: tail, extension_cons.mpr ⟨List.mem_range.mp hc, hp, hvalid⟩,
        by simpa [List.append_assoc] using heq, haccept⟩
    · simp [hp] at hf

private theorem search_complete {n : Nat} {region : Regions} {allowed : Allowed}
    {accept : List Cell → Bool} {rows : List Nat} {past tail : List Cell}
    (hvalid : ValidExtension n region allowed rows past tail) (haccept : accept (past ++ tail) = true) :
    ∃ answer, search n region allowed accept rows past = some answer := by
  induction rows generalizing past tail with
  | nil =>
    have ht : tail = [] := List.map_eq_nil_iff.mp hvalid.1
    subst tail
    exact ⟨past, by simpa [search] using haccept⟩
  | cons r rows ih =>
    cases tail with
    | nil => simp [ValidExtension] at hvalid
    | cons q tail =>
      rcases q with ⟨s, c⟩
      have heq : s = r := (List.cons.inj (by simpa using hvalid.1)).1
      subst s
      obtain ⟨hbound, hp, hext⟩ := extension_cons.mp hvalid
      obtain ⟨answer, ha⟩ := ih hext (by simpa [List.append_assoc] using haccept)
      rw [search]
      exact pick_complete (List.mem_range.mpr hbound) (by simpa [hp] using ha)

/-- Zero answers, the sole answer, or two distinct witnesses. -/
def solve (n : Nat) (region : Regions) (allowed : Allowed) : List (List Cell) :=
  match search n region allowed (fun _ => true) (List.range n) [] with
  | none => []
  | some first =>
    match search n region allowed (fun sol => decide (sol ≠ first)) (List.range n) [] with
    | none => [first]
    | some second => [first, second]

theorem solve_of_unique {n : Nat} {region : Regions} {allowed : Allowed} {solution : List Cell}
    (hvalid : Valid n region allowed solution)
    (hunique : ∀ other, Valid n region allowed other → other = solution) :
    solve n region allowed = [solution] := by
  obtain ⟨first, hfirst⟩ := search_complete hvalid (accept := fun _ => true) rfl
  obtain ⟨tail, ht, heq, _⟩ := search_sound hfirst
  have hf : first = solution := (by simpa using heq : first = tail).trans (hunique tail ht)
  have hfirstSol : search n region allowed (fun _ => true) (List.range n) [] = some solution := by
    rw [hfirst, hf]
  cases hnext : search n region allowed (fun sol => decide (sol ≠ solution)) (List.range n) [] with
  | none => simp only [solve, hfirstSol, hnext]
  | some second =>
    obtain ⟨tail, htail, heq, hne⟩ := search_sound hnext
    have hequal : second = solution := (by simpa using heq : second = tail).trans (hunique tail htail)
    simp [hequal] at hne

theorem solve_singleton_iff {n : Nat} {region : Regions} {allowed : Allowed} {solution : List Cell} :
    solve n region allowed = [solution] ↔
      Valid n region allowed solution ∧ (∀ other, Valid n region allowed other → other = solution) := by
  refine ⟨?_, fun ⟨hv, hu⟩ => solve_of_unique hv hu⟩
  intro h
  cases hfirst : search n region allowed (fun _ => true) (List.range n) [] with
  | none => simp [solve, hfirst] at h
  | some first =>
    cases hnext : search n region allowed (fun sol => decide (sol ≠ first)) (List.range n) [] with
    | some second => simp only [solve, hfirst, hnext, List.cons.injEq, List.cons_ne_nil, and_false] at h
    | none =>
      have hf : first = solution := by simpa only [solve, hfirst, hnext, List.cons.injEq, and_true] using h
      obtain ⟨tail, hv, heq, _⟩ := search_sound hfirst
      have ht : tail = solution := (by simpa using heq.symm : tail = first).trans hf
      refine ⟨ht ▸ hv, ?_⟩
      intro other hother
      by_cases hequal : other = solution
      · exact hequal
      · have ha : (fun sol => decide (sol ≠ first)) ([] ++ other) = true := by simp [hf, hequal]
        obtain ⟨witness, hw⟩ := search_complete (accept := fun sol => decide (sol ≠ first)) hother ha
        rw [hnext] at hw
        contradiction

def flatRegions (n : Nat) (regions : Array Nat) : Regions :=
  fun p => regions[p.1 * n + p.2]?.getD 0

def flatAllowed (n : Nat) (allowed : Array Bool) : Allowed :=
  fun p => allowed[p.1 * n + p.2]?.getD false

def solveFlat (n : Nat) (regions : Array Nat) (allowed : Array Bool) : List (List Nat) :=
  (solve n (flatRegions n regions) (flatAllowed n allowed)).map (List.map Prod.snd)

/-- The exported exhaustive solver returns the unique placement at any size. -/
theorem solveFlat_of_unique {n : Nat} {regions : Array Nat} {allowed : Array Bool} {solution : List Cell}
    (hvalid : Valid n (flatRegions n regions) (flatAllowed n allowed) solution)
    (hunique : ∀ other, Valid n (flatRegions n regions) (flatAllowed n allowed) other → other = solution) :
    solveFlat n regions allowed = [solution.map Prod.snd] := by
  simp [solveFlat, solve_of_unique hvalid hunique]

#print axioms solveFlat_of_unique
#print axioms solve_singleton_iff

end StarExact
