# Service catalogue source register

Reviewed: 2026-11-29  
Repository: `cybercafe90/cybercafe12`  
Data migration: `20261129000100_verified_service_catalogue_guidance.sql`

This register documents why each service record may display an official link or a document/preparation checklist. An official link verifies the destination, not the applicant's eligibility or approval. The live authority portal and case-specific instructions always take priority.

## Verified service sources

| Catalogue service | Official source | What was verified | Checklist policy |
|---|---|---|---|
| Domicile Certificate | https://jansugam.jk.gov.in/getServiceDesc.html?serviceId=19080002 | J&K Jansugam Revenue service, Rule 5 routes, applicant identity/address and route-specific evidence | Show only the evidence categories published on the service page; exact route is case-specific |
| Income Certificate | https://jansugam.jk.gov.in/getServiceDesc.html?serviceId=18340013 | J&K Jansugam Revenue service, individual applicant, applicant/dependent identity and address, ration card, income evidence and land record where relevant | Show official enclosure categories; authority decides which apply |
| Fard / Jamabandi Assistance | https://landrecords.jk.gov.in/ | J&K Government order confirms digitised Records of Rights and online search by survey number/owner name | No generic document checklist; distinguish search from certified extract or correction |
| PAN Card Assistance | https://www.incometaxindia.gov.in/en/pan | Income Tax Department current PAN form categories and supporting proof types | Show proof categories only; exact evidence depends on applicant type and current form |
| ABHA Assistance | https://abdm.gov.in/strapicms/uploads/ABHA_Brochure_Piano_final_b972459053.pdf | National Health Authority brochure describes Aadhaar-based ABHA creation and alternative supported routes | State that the Aadhaar-based flow uses Aadhaar and mobile and does not require document upload; consent belongs to applicant |
| MSME / Udyam Assistance | https://udyamregistration.gov.in/ | Ministry of MSME states registration is free, online, paperless and no proof upload is required; Aadhaar and entity-specific PAN/GSTIN rules | Show preparation inputs, not an invented upload checklist |
| Food Licence / FSSAI Assistance | https://foscos.fssai.gov.in/ | Official FoSCoS portal provides KOB eligibility, documents, fee and application instructions; J&K state documents are available | Do not publish a generic checklist; exact list depends on kind of business and premises |
| Trademark Application Assistance | https://ipindia.gov.in/application-workflow/trademark-filing-process | IP India filing steps, applicant categories, mark representation, goods/services class and conditional affidavit/POA | Show general information and conditional supporting material; legal ownership/class selection remains applicant's responsibility |
| Driving Licence / Learner Licence / Renewal | https://parivahan.gov.in/parivahan/ and https://mparivahan.parivahan.gov.in/docs/Form-2.pdf | Parivahan's published proof categories and conditional Forms 1, 1A and 5 | Use only conditional wording; the live portal's selected service/class controls |
| RC-related Services | https://mparivahan.parivahan.gov.in/mstatic/english/rc-info-ownership.html | Official ownership-transfer guidance and Form 29/30, RC, insurance, PUC and conditional supporting documents | Clearly scope listed items to transfer-of-ownership cases; other RC transactions differ |
| Challan Information Assistance | https://parivahan.gov.in/parivahan/ | Official Parivahan portal | No document checklist until the exact challan workflow requires one |
| Birth / Death Registration Assistance | https://smcsrinagar.jk.gov.in/ | SMC Citizen Services lists Birth & Death Registration and links to the J&K citizen service route | No generic checklist; delayed registration and non-availability cases differ |
| Building Permission Assistance | https://huddobps.jk.gov.in/ | SMC official website links its Construction & Building Permission service to this J&K system | No generic checklist; property, proposal and jurisdiction-specific |
| Trade Licence Assistance | https://smctradetax.jk.gov.in/ | SMC official e-Billing and Revenue Portal describes new trade registration and renewal | No generic checklist; business category and municipal requirements control |
| Labour Registration Assistance | https://www.jklabour.com/ | J&K Official Gazette identifies this as the Labour Department online portal for labour-law registrations, licences, notices and returns | No generic checklist; use the selected form's current instructions |

## Intentionally not populated

The following service records remain without a verified official document checklist and/or service-specific official link: insurance products and claims, most artisan/weaver services, construction-worker and welfare registrations, generic category/residence/character certificates, mutation and other revenue requests, and other municipal services.

Do not copy documents from a related service into these records. Obtain the exact service page, current notification or live application checklist first.

## Maintenance rules

1. A URL may be marked verified only after checking that it is controlled by the responsible authority or is explicitly linked by that authority.
2. A verified URL does not mean every displayed document applies to every applicant.
3. Never turn examples, recommended proofs, conditional documents or an alternative proof list into a universal mandatory checklist.
4. For empty checklists, show that verification is pending and ask the customer to confirm the exact case before collecting documents.
5. Do not collect Aadhaar OTPs, passwords, UPI PINs or banking credentials.
6. Recheck links and document rules before each material catalogue update. Record the source and review date in this file.
7. Government fees, third-party provider fees and BABA'S CYBER CAFE assistance charges must remain separate.


## Publication controls added in the release branch

The migration adds separate verification flags for document checklists, eligibility and application steps. It first clears legacy checklist content and old source flags for active records, then repopulates only the explicitly reviewed services above. The customer UI renders each guidance field only when its corresponding verification flag is true. A verified department portal link alone does not cause a checklist to be treated as verified. This is a fail-closed rule: unverified or legacy text is not displayed as an official requirement.
