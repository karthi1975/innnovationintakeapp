# Inherent Risk Questionnaire (IRQ): questions only

Transcribed 2026-12-11 from a printout of the University of Utah IT Portal catalog item "Inherent Risk Questionnaire" (ServiceNow). The printout is `UU Catalog Item - IRQ.pdf` in this folder; the names and emails on it are placeholders (D-58). This file has the questions and options only. Owner: Information Security Office (the form says questions go to its GRC team). The form says its questions align with Policy 4-004.

`*` = marked required on the form. Types are as the form shows them.

## Requester information
| Question | Type |
|---|---|
| Name * | person |
| uNID | text (filled from the person) |
| Primary email address * | text |
| Department org id | text |
| Assessment date * | date |

## Department head information
| Question | Type |
|---|---|
| Department head for the information system | person |
| Department head email address | text |
| Department head department | text |

## IT support information
| Question | Type |
|---|---|
| IT support for the information system * | person |
| IT support email address | text |
| IT support department | text |

## Information system questions
| Question | Type | Options |
|---|---|---|
| Information system * | short text | |
| Information system description * | long text | "Provide a brief description relating to the business functionality that this system supports." |
| Which entities will utilize this information system? * | multi choice | Campus; Hospitals and Clinics; Health Sciences |
| Importance of information system * | single choice | Not important; Somewhat important; Important; Very important; Critically important |
| Recovery time * | single choice | 1 (shortest) to 5 (longest) |
| Recovery point objectives * | single choice | 1 (shortest) to 5 (longest) |
| Number of administrators * | single choice | 0-4; 5-10; 11+ |
| Do you have a signed contract with the vendor? * | yes/no | |
| Is this information system currently in production? * | yes/no | |
| Does this information system interface with other systems? * | yes/no | |
| Is the information system physically located in a building on University property? * | yes/no | |
| How is data/information entered into this information system? * | multi choice | API; Manual entry; Other |

## Basic system information
| Question | Type | Options |
|---|---|---|
| Approximate number of users who will access this information system * | single choice | 1-25; 26-100; 101-5,000; 5,001-10,000; 10,001+ |
| Types of users who access this information system * | multi choice | Business Associates/Other Affiliates; Contractors/Temporary/Non-Employee Users; Employees/Faculty/Staff; Patients; Students; Vendor/Technical Support |
| Type of architecture (highest level of exposure) * | single choice | Single-Workstation Install; Intranet-Only Client/Server; Intranet-Only Web; Internet-Facing Client/Server; Internet-Facing Web Application |
| Approximate number of individual data records stored * | single choice | 0-499; 500-10,000; 10,001-100,000; 100,001+ |

**Restricted data the system creates, maintains, processes or transmits** (each yes/no, required): PII; PHI; PCI; Financial Information; Donor Information; Authentication Information.

**Sensitive data** (each yes/no, required): Intellectual Property; DNPAAI (Designated Non-Public Academic Activity Information); Employee Information; Student Information; Current Litigation Materials; Contracts; Physical Building and Utilities Detail Documentation.

## Data classification and encryption (each yes/no, required)
- Does the information system encrypt data at rest?
- Does the information system transmit University data outside the University network?
- Is this a cloud service?
- Is restricted or sensitive data in any development, testing, or QA environments?

## Regulatory compliance
Is the information system subject to any of the following? (each yes/no, required): Contractual obligations; CUI; FedRAMP/GovRAMP; FERPA; FISMA; HIPAA; PCI DSS; Other.

## Information system security
| Question | Type | Options |
|---|---|---|
| Who maintains the information system? * | single choice | IT Support Contact; UIT/ITS; Vendor; Other |
| Who configures the information system? * | single choice | IT Support Contact; UIT/ITS; Vendor; Other |
| What operating system(s) does the information system use? * | multi choice | Linux; macOS 13 or newer; macOS 12 or older; Windows 11; Windows 10; Windows 8.1, 7, XP or older; Windows Server 2022 or newer; Windows Server 20H2 or older; Other |
| What kind of information system is this? * | single choice | Software as a service (SaaS); On-premise system; Medical device; Other |
| Is the software development for this information system being outsourced? * | yes/no | |

## Access, logging, change, backup (each yes/no, required)
- Does the information system use the University's single sign-on (SSO)?
- Does this information system create logs?
- Are test, development, and production environments physically, logically, or virtually separated?
- Are backups maintained per regulatory or contractual requirements?
- Are backups in place?

The form ends with "Add attachments" and Submit.
