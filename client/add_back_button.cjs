const fs = require('fs');
const path = require('path');

const files = [
  "TaxesReportPage.tsx",
  "WasteReportPage.tsx",
  "StaffTipsReportPage.tsx",
  "ShiftReportPage.tsx",
  "StaffCommissionReportPage.tsx",
  "InvoicesReportPage.tsx",
  "DailyPaymentsReportPage.tsx",
  "RecipeCostingReportPage.tsx",
  "ExpensesReportPage.tsx",
  "DailySalesReportPage.tsx",
  "ProductWiseReportPage.tsx",
  "CustomersReportPage.tsx",
  "PaymentReceivedReportPage.tsx",
  "MultiOutletReportPage.tsx"
];

const dir = "g:/Restaurant POS/client/src/pages/reports";

files.forEach(file => {
  const filePath = path.join(dir, file);
  if (!fs.existsSync(filePath)) return;
  
  let content = fs.readFileSync(filePath, 'utf8');
  
  if (!content.includes('BackButton')) {
    // add import
    content = content.replace(
      "import { ReportLayout } from './ReportsLayout';",
      "import { ReportLayout } from './ReportsLayout';\nimport { BackButton } from '../../components/ui/BackButton';"
    );
    
    // some might not have ReportsLayout from ./ReportsLayout, they might use something else or use different quotes
    if (!content.includes('import { BackButton }')) {
       // fallback import addition
       content = "import { BackButton } from '../../components/ui/BackButton';\n" + content;
    }
    
    // Find return statement and <ReportLayout>
    const regex = /(return\s*\(\s*)(\<ReportLayout)/m;
    content = content.replace(regex, "$1<>\n      <BackButton fallback=\"/app/reports\" label=\"Back to Reports\" />\n      $2");
    
    // The `<ReportLayout>` has a closing tag. Since we wrapped with `<>`, we need to wrap the whole return block.
    // However, finding the closing tag of <ReportLayout> is tricky without AST.
    // Instead, since it usually returns <ReportLayout ...> ... </ReportLayout>, we can just wrap the outer level.
    // Actually, ReportLayout is the root component returned by these pages.
    const closeRegex = /(<\/ReportLayout>\s*)\)/m;
    content = content.replace(closeRegex, "$1</>\n  )");
    
    fs.writeFileSync(filePath, content);
  }
});
