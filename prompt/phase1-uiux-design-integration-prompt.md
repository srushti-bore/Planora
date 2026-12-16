# Planora Phase 1 — UI/UX Design Integration and Final Implementation Planning

**Project:** Planora  
**Repository:** `D:\Planora`  
**Design Reference Package:** `D:\Planora\docs\Planora_UIUX_Design_Reference_Package`

## 1. Objective

We have already completed Phase 0 and received the proposed Phase 1: Classic CRUD and UI implementation plan.

I have now finalized the visual direction for Planora and placed the complete UI/UX Design Reference Package at:

`D:\Planora\docs\Planora_UIUX_Design_Reference_Package`

Your task is to integrate this design package with the existing Phase 1 implementation plan and prepare one consolidated, technically accurate implementation plan.

**This is a planning and reconciliation task only. Do not begin implementation.**

## 2. Mandatory Documents to Inspect

Read and understand:

1. `AGENTS.md`
2. `docs/PHASES.md`
3. `docs/SRS.md`
4. `docs/ARCHITECTURE.md`
5. `docs/SECURITY.md`
6. Existing Phase 1 implementation requirements.
7. All files inside `docs/Planora_UIUX_Design_Reference_Package/`

Inside the design package, pay particular attention to:

- `design-tokens.json`
- `planora-tokens.css`
- `ANTIGRAVITY_IMPLEMENTATION_BRIEF.md`
- `README.md`
- All three reference images.

Do not skip the actual reference images.

## 3. Non-Negotiable Design Direction

The supplied four-period dashboard concept is the selected visual direction.

The changing sky and celestial elements are Planora's visual identity.

Implement the design specification around these exact requirements:

### Morning — 06:00–10:59
- Large, clearly visible sun rising above the horizon.
- Warm pastel cream, yellow and peach environment.
- Animated sunrise movement.

### Afternoon — 11:00–15:59
- Visible bright sun.
- Pastel light-blue sky.
- Subtle clouds and daylight atmosphere.

### Evening — 16:00–18:59
- Clearly visible sun descending towards and below the horizon.
- Pastel blush, rose and peach palette.
- Animated sunset movement.

### Night — 19:00–05:59
- Clearly visible crescent moon.
- Multiple visible stars.
- Muted midnight-blue environment.

### Design restrictions
- No glassmorphism.
- No green accent.
- No generic AI-looking gradients or decoration.
- No crowded dashboards.
- No unnecessary widgets.
- No excessive shadows or blur.
- Preserve original icon and emoji colours.
- Maintain generous padding and spacing.
- Keep the actual task-management interface simple.

### Animation requirements
- GSAP for animations.
- Lenis for smooth scrolling.
- Animated sunrise and sunset.
- Natural transitions between all four time periods.
- Subtle cloud and star movement.
- Optional 3D elements must remain secondary.
- Respect `prefers-reduced-motion`.
- Performance must remain smooth, without visible lag or excessive blur.

## 4. Complete Phase 1 Screen Specification

Integrate the design direction into the existing functional scope:

1. Main Dashboard
2. Task Management
3. Create Task
4. Edit Task
5. Delete Confirmation
6. Empty State
7. Loading State
8. Error State
9. Responsive Mobile Layout
10. Responsive Tablet Layout
11. Responsive Desktop Layout
12. Light Theme
13. Dark Theme
14. System Theme

Do not introduce additional product features outside the approved Phase 1 scope.

## 5. Responsive Requirements

The design must adapt intelligently to:

- Mobile: 360px and above.
- Tablet: 768px and above.
- Desktop: 1024px and above.
- Wide desktop: 1440px and above.

Requirements:

- Fluid layouts.
- CSS Grid and Flexbox.
- Adaptive typography and spacing.
- Touch-friendly controls.
- No horizontal overflow.
- Responsive dialogs and forms.
- The sun, moon and stars must remain clearly visible on smaller screens.
- Do not simply shrink the desktop layout to fit mobile.

## 6. Technical Reconciliation

Review the original Phase 1 plan and identify all required dependencies.

At minimum, evaluate:

- `swr` for data fetching.
- `gsap` for animation.
- `lenis` for smooth scrolling.

Determine whether additional dependencies are genuinely required.

For every proposed dependency, provide:
- Purpose.
- Stable compatible version.
- Runtime or development classification.
- Reason it is needed.

Also reconcile:
- Existing Next.js App Router architecture.
- Server Components and Client Components.
- APP_TIMEZONE-based time-period selection.
- Light/Dark/System theme behaviour.
- Existing API and repository architecture.
- Testing strategy for task functionality and visual behaviour.

Do not introduce unnecessary libraries.

## 7. Required Deliverables

Prepare one consolidated document:

`docs/PHASE1_FINAL_IMPLEMENTATION_PLAN.md`

It must contain:

1. Phase 1 objectives and scope.
2. Requirements traceability.
3. Screen-by-screen UI/UX specification.
4. Design token integration.
5. Four-period atmospheric scene implementation.
6. Animation and motion specification.
7. Responsive behaviour.
8. Component architecture.
9. Backend implementation sequence.
10. Frontend implementation sequence.
11. Dependency approval list.
12. Unit and integration testing strategy.
13. Responsive and visual verification strategy.
14. Performance and accessibility requirements.
15. Risks, conflicts and unresolved decisions.
16. Phase 1 acceptance criteria.

The original approved Phase 0 work must remain untouched.

## 8. Strict Execution Restrictions

- Do not modify application source files.
- Do not install npm packages.
- Do not modify the database schema.
- Do not generate migrations.
- Do not implement any UI components.
- Do not begin Phase 1.
- Do not modify the original design reference images or tokens.
- Do not silently change any user-approved design requirement.
- Do not access, print or expose `.env` files or credentials.

If you identify a technical limitation or conflict, document it and request Product Owner approval.

## 9. Final Approval Gate

After creating the consolidated plan:

1. Summarize what has been reconciled.
2. List every proposed dependency.
3. Identify any unresolved decisions.
4. Show the complete screen inventory.
5. Explain how the four-period animations will work.
6. Confirm that mobile, tablet and desktop are covered.
7. Provide the file path of the completed plan.

**STOP after submitting the plan.**

Wait for my explicit Product Owner approval before installing dependencies or writing any Phase 1 implementation code.
