/**
 * The built-in rule sets. `core` checks every plan; a plan picks the others with `rules residential feng-shui`
 * (residential when it picks none) and overrides any rule by writing it again in its own `rules` block.
 */
import { builtInSet, type RuleSet } from './ruleLanguage.ts';

export const RULE_SET_TEXT: Readonly<Record<string, string>> = {
  core: `rules "core"
  door
    - swing-into stair error "A door must not swing over a stair"
  space kind stair
    - not open-in any error "A stair must arrive in a space, not at a wall"
`,
  residential: `rules "residential"
  space kind bedroom bath closet
    - open-in room error "A private room must not be entered through another private room"
    - have fridge error "A fridge belongs in a kitchen, not a bedroom or bathroom"
  space kind bath
    - open-in bedroom closet bath ok
  space kind closet
    - open-in bedroom bath ok
  space kind bath laundry
    finish
      - floor carpet wood oak walnut laminate "Water ruins carpet and wood: give a wet room a tile or stone floor"
      - floor waterproof preferred
  space kind bedroom
    - open-in shared preferred
    - next-to bath preferred
    - have wardrobe against wall preferred
  space kind office
    - open-in shared preferred
  space kind kitchen
    - open-in room error "A kitchen must not open into a bedroom or bathroom"
  furniture kind bed
    - against wall preferred
  space kind living
    - have sofa faces tv preferred
  space kind stair
    - rises-to shared preferred
`,
  commercial: `rules "commercial"
  space kind bath
    - open-in food error "A toilet must not open straight into a dining or food area"
  space kind stair
    - narrower 3ft6in error "A stair in a public building is at least 3ft 6in wide"
  entrance
    - narrower 3ft "A public entrance door is at least 3ft wide"
`,
  'feng-shui': `rules "feng-shui"
  furniture kind bed
    - not faces door preferred
    - not against window preferred
  furniture kind desk
    - faces door preferred
  furniture kind sofa
    - against wall preferred
  entrance
    - not swing-into stair preferred
`,
};

export const BUILT_IN_RULES: readonly RuleSet[] = Object.values(RULE_SET_TEXT).map(builtInSet);
export const DEFAULT_RULE_SETS: readonly string[] = ['residential'];
