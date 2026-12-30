# Geographic Data Provenance & Demo Disclosure (`GEO_DATA_PROVENANCE.md`)

All geographic reference records and demonstration scenarios used by **NagarPulse UP** are defined in:
- [`src/data/up-locations.ts`](../src/data/up-locations.ts) — 20 Uttar Pradesh urban wards and rural administrative locations
- [`src/data/demo-seed.ts`](../src/data/demo-seed.ts) — 18 synthetic bilingual complaints, 6 municipal fleet units, and initial Lucknow dispatch run

---

## 1. Sources & Attribution

| Data Component | Source / Standard | License / Usage |
| :--- | :--- | :--- |
| **City, Ward & Block Centroids** | **OpenStreetMap Nominatim** place centers | ODbL (Open Database License) |
| **Urban & Rural Administrative Hierarchy** | **Census of India** & **Local Government Directory (LGD)**, Ministry of Panchayati Raj (`District → Block → Gram Panchayat → Village`) | Public administrative nomenclature |
| **Spatial Indexing & Boundaries** | **Uber H3** (`h3-js`, Resolution 8 hexagonal cells) | Apache-2.0 |
| **Basemap Style** | Inline offline UP GeoJSON style (`src/components/dashboard/up-map-style.ts`) | Project-authored (zero external tile dependencies) |

---

## 2. Seeded Location Inventory (20 Total — All Tagged `isDemoData: true`)

### Lucknow (`LKO`) — 8 Urban Wards + 2 Rural Locations
| ID | Type | Ward / Village | Hierarchy (Rural) | Landmark | Coordinates (`lat, lng`) | Sensitive Zone |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `loc_lko_hazratganj` | urban | Hazratganj | — | Hazratganj Metro Crossing & Mahatma Gandhi Marg | `26.8467, 80.9462` | `transit` |
| `loc_lko_gomti_nagar` | urban | Gomti Nagar | — | Dr. Ram Manohar Lohia Hospital Gate, Vibhuti Khand | `26.8500, 81.0000` | `hospital` |
| `loc_lko_alambagh` | urban | Alambagh | — | Alambagh ISBT Bus Terminal Road | `26.8145, 80.8965` | `transit` |
| `loc_lko_aminabad` | urban | Aminabad | — | Aminabad Inter College & Jhandewala Park | `26.8470, 80.9278` | `school` |
| `loc_lko_indira_nagar` | urban | Indira Nagar | — | Munshi Pulia & Kendriya Vidyalaya Sector 14 | `26.8756, 80.9958` | `school` |
| `loc_lko_chowk` | urban | Chowk | — | KGMU Trauma Centre Approach Road | `26.8662, 80.9096` | `hospital` |
| `loc_lko_aliganj` | urban | Aliganj | — | Purania Chauraha & Kendriya Vidyalaya Aliganj | `26.8920, 80.9410` | `school` |
| `loc_lko_chinhat` | urban | Chinhat | — | Chinhat Tiraha Faizabad Highway | `26.8802, 81.0448` | `transit` |
| `loc_lko_rural_itaunja` | rural | Itaunja Khas | Lucknow → Bakshi Ka Talab → Itaunja | Primary Health Centre | `27.0815, 80.9122` | `hospital` |
| `loc_lko_rural_kankaha` | rural | Kankaha | Lucknow → Mohanlalganj → Gosainganj | Panchayat Bhawan | `26.6820, 80.9740` | `panchayat_bhavan` |

### Varanasi (`VNS`) — 4 Urban Wards + 1 Rural Location
| ID | Type | Ward / Village | Hierarchy (Rural) | Landmark | Coordinates (`lat, lng`) | Sensitive Zone |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `loc_vns_dashashwamedh` | urban | Dashashwamedh | — | Godowlia Chowk & Dashashwamedh Ghat Road | `25.3069, 83.0104` | `transit` |
| `loc_vns_lanka` | urban | Lanka | — | BHU Trauma Centre Gate, Lanka Chauraha | `25.2797, 83.0014` | `hospital` |
| `loc_vns_sigra` | urban | Sigra | — | Sigra Stadium & Nagar Nigam Crossing | `25.3131, 82.9896` | `transit` |
| `loc_vns_sarnath` | urban | Sarnath | — | Sarnath Central School & Museum Marg | `25.3762, 83.0227` | `school` |
| `loc_vns_rural_karkhiyaon` | rural | Karkhiyaon | Varanasi → Pindra → Phoolpur | Govt Inter College | `25.4480, 82.8630` | `school` |

### Kanpur (`KNU`) — 4 Urban Wards + 1 Rural Location
| ID | Type | Ward / Village | Hierarchy (Rural) | Landmark | Coordinates (`lat, lng`) | Sensitive Zone |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `loc_knu_civil_lines` | urban | Civil Lines | — | Ursula Horsman Memorial Hospital Gate | `26.4730, 80.3510` | `hospital` |
| `loc_knu_swaroop_nagar` | urban | Swaroop Nagar | — | LLR (Hallet) Hospital & Medical College Road | `26.4805, 80.3135` | `hospital` |
| `loc_knu_kidwai_nagar` | urban | Kidwai Nagar | — | Kidwai Nagar Boys Inter College | `26.4250, 80.3260` | `school` |
| `loc_knu_kalyanpur` | urban | Kalyanpur | — | Kalyanpur Metro Station & GT Road | `26.5015, 80.2580` | `transit` |
| `loc_knu_rural_araul` | rural | Araul Dehat | Kanpur Nagar → Bilhaur → Araul | Community Water Tank | `26.8330, 80.0680` | `panchayat_bhavan` |

---

## 3. Coordinate Accuracy & Synthetic Demo Disclaimers

> **IMPORTANT DISCLOSURE:** NagarPulse UP is **not** affiliated with or connected to any official Uttar Pradesh government portal or live municipal vehicle GPS feed.

1. **`DEMO DATA`:** The 18 pre-seeded civic complaints (10 in Lucknow, 4 in Varanasi, 4 in Kanpur) and all operator accounts (`dispatcher`, `admin`) are synthetic demonstration fixtures tagged `isDemoData: true` and surfaced with a prominent **`DEMO DATA`** badge in the dashboard header.
2. **`SIMULATED FLEET`:** The 6 municipal vehicle records (`UP32-NG-101/204/309/412`, `UP65-NG-501`, `UP78-NG-601`) and depot coordinates are illustrative fixtures. Real-time vehicle positions are deterministically computed from dispatch timestamps (`computeSimulationSnapshot`) and visibly tagged **`SIMULATED FLEET`**.
3. **Approximate Road Routing:** When `OSRM_BASE_URL` is unset, driving distance and duration use a Haversine $\times 1.32$ road-circuity approximation at `28 km/h`, explicitly labeled **`Approximate Fallback`** in the Route Optimization view.
4. **Approximate Centroids:** Ward and village coordinates represent approximate locality centers for H3 spatial indexing and hackathon visualization—not survey-grade cadastral boundaries.
