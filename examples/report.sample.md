# Product consistency report

Source: products.csv. Products checked: 7. Products with findings: 6.

| Check | Findings |
| --- | ---: |
| material-conflict | 1 |
| size-mismatch | 1 |
| colour-option | 1 |
| care-conflict | 1 |
| imitation-material | 1 |
| pack-count | 1 |
| vegan-claim | 1 |
| percent-total | 1 |

## Blue Stoneware Mug 350ml

Handle: `blue-mug`

- **check** (size-mismatch): Title says 350ml, the description says 250ml.
  - title: "Blue Stoneware Mug 350ml"
  - description: "Holds 250ml."
- **check** (colour-option): Title says Blue, no Color option matches.
  - title: "Blue Stoneware Mug 350ml"
  - option: "Color: White"
- **error** (care-conflict): Says dishwasher safe and also says it is not.
  - description: "Dishwasher safe."
  - description: "Hand wash only to protect the glaze."

## Vegan Hand Balm 50ml

Handle: `balm`

- **error** (vegan-claim): Sold as vegan, but the description names beeswax.
  - title: "Vegan Hand Balm 50ml"
  - description: "Shea butter and beeswax in a 50 ml tin."

## 100% Cotton Classic Tee

Handle: `classic-tee`

- **error** (material-conflict): Title says 100% cotton, the description lists a blend with polyester.
  - title: "100% Cotton Classic Tee"
  - description: "Fabric: 60% cotton, 40% polyester"

## Glass Pantry Jars Set of 6

Handle: `pantry-jars`

- **error** (pack-count): Title says 6, the description says 4.
  - title: "Glass Pantry Jars Set of 6"
  - description: "This set of 4 jars keeps dry food fresh."

## Cushioned Running Socks

Handle: `socks`

- **error** (percent-total): Composition adds up to 105%, not 100%.
  - description: "75% cotton, 25% nylon, 5% elastane."

## Leather Travel Wallet

Handle: `travel-wallet`

- **error** (imitation-material): Title says "leather", the description says "PU leather".
  - title: "Leather Travel Wallet"
  - description: "A slim wallet made from PU leather with six card slots."
