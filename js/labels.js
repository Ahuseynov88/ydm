// Audit jurnalı üçün Azərbaycan dilində adlar
export const ACTIONS = {
  CREATE: "Yaradıldı", UPDATE: "Dəyişdirildi", ACTIVATE: "Aktiv edildi", DEACTIVATE: "Deaktiv edildi",
  LOGIN: "Giriş", LOGIN_FAILED: "Uğursuz giriş", SHIFT_OPEN: "Növbə açıldı", SHIFT_CLOSE: "Növbə bağlandı",
  SHIFT_PAUSE: "Növbə dayandırıldı", SHIFT_RESUME: "Növbə davam etdi", SHIFT_STAFF_CHANGE: "Növbədə işçi dəyişdi", ROSTER_SAVE: "Növbə qrafiki",
  PRICE_CHANGE: "Qiymət dəyişdi", METER_CORRECTION: "Sayğac düzəlişi", SETTING_CHANGE: "Tənzimləmə dəyişdi",
  ROLE_PERMISSIONS: "Rol icazələri", PASSWORD_RESET: "Şifrə dəyişdi",
  KEY_SALES_SAVE: "Açar satışı yazıldı", KEY_SALES_IMPORT: "Açar satışı import", VOID: "Ləğv edildi",
  APPROVE: "Təsdiqləndi", REJECT: "Rədd edildi", SETTLEMENT_CONFIRM: "Hesablaşma təsdiqləndi", SETTLEMENT_CANCEL: "Hesablaşma ləğv edildi",
  TANK_OPENING: "Çən: ilkin qalıq", TANK_TRANSFER: "Çən: köçürmə", TANK_DRAIN: "Çən: boşaltma", TANK_DIRECT_SALE: "Çən: birbaşa satış",
  TANK_MEASURE: "Çən: ölçmə", TANK_MOVEMENT_CANCEL: "Çən hərəkəti ləğv", TANK_CALIBRATION: "Dərəcələmə cədvəli",
  CUSTOMER_SALE: "Topdan satış", CUSTOMER_SALE_CANCEL: "Topdan satış ləğv edildi",
  PURCHASE_POST: "Qaimə təsdiqləndi", PURCHASE_CANCEL: "Qaimə ləğv edildi",
  ATTENDANCE_IN: "Gəliş (QR)", ATTENDANCE_OUT: "Gediş (QR)", ATTENDANCE_MARK: "Davamiyyət qeydi", PIN_SET: "PIN təyin edildi",
  FIN_INCOME: "Xəzinə: gəlir", FIN_EXPENSE: "Xəzinə: xərc", FIN_TRANSFER: "Xəzinə: köçürmə", FIN_OPENING: "Xəzinə: ilkin qalıq",
  FIN_CUSTOMER_RECEIPT: "Müştəridən ödəniş", FIN_SUPPLIER_PAYMENT: "Təchizatçıya ödəniş", FIN_POS_TO_BANK: "POS → bank", FIN_CANCEL: "Xəzinə: ləğv",
  COUPON_BATCH: "Talon dəsti verildi", COUPON_BATCH_CANCEL: "Talon dəsti ləğv edildi", COUPON_VOID: "Talon ləğv edildi",
  LIMIT_OVERRIDE: "Müştəri limitinin keçilməsi təsdiqləndi", PURCHASE_ROAD_TAX: "Alış qaimələrində yol vergisi ayrıldı",
  COUPON_REDEEM: "Talonla yanacaq", VEHICLE_FILL: "Avtomobil kartı ilə yanacaq", CARD_RENEW: "Kart yeniləndi",
  SALES_INVOICE: "Satış qaiməsi", SALES_INVOICE_CANCEL: "Satış qaiməsi ləğv edildi",
  DELETE: "Silindi", FIN_CORRECT: "Xəzinə: rəhbər düzəlişi", PURCHASE_CORRECT: "Qaimə düzəlişi", RESTORE: "Arxivdən bərpa", DATA_WIPE: "Məlumat silindi",
  PAYROLL_BUILD: "Maaş hesablandı", PAYROLL_EDIT: "Maaş sətri dəyişdi", PAYROLL_APPROVE: "Maaş təsdiqləndi", PAYROLL_REOPEN: "Maaş təsdiqi geri alındı",
  PAYROLL_PAY: "Maaş ödənildi", PAYROLL_UNPAY: "Maaş ödənişi geri alındı",
};
export const ENTITIES = {
  station: "Məntəqə", fuel_type: "Yanacaq növü", tank: "Çən", dispenser: "Kalonka", nozzle: "Tapança", employee: "İşçi",
  user: "İstifadəçi", shift: "Növbə", fuel_price: "Qiymət", meter_reading: "Sayğac", setting: "Tənzimləmə", role: "Rol",
  supplier: "Təchizatçı", purchase: "Alış qaiməsi",
  payment: "Nağdsız ödəniş", expense: "Xərc", settlement: "Hesablaşma", attendance: "Davamiyyət", customer: "Müştəri",
  fin_transaction: "Xəzinə əməliyyatı", fin_account: "Pul hesabı", fin_category: "Xəzinə kateqoriyası",
  vehicle: "Avtomobil", coupon_batch: "Talon dəsti", coupon: "Talon", sales_invoice: "Satış qaiməsi",
  payroll: "Maaş", system: "Sistem", expense_category: "Xərc kateqoriyası",
  shift_roster: "Növbə qrafiki", customer_sale: "Topdan satış",
};

export const PAY_KIND = { CARD: "Kart (POS)", COUPON: "Talon", CREDIT: "Nisyə" };
export const ABSENCE = { SICK: "Xəstə", LEAVE: "Məzuniyyət", EXCUSED: "İcazəli", UNEXCUSED: "İcazəsiz" };
export const TANK_KIND = {
  OPENING: "İlkin qalıq", RECEIPT: "Qəbul (qaimə)", SALE: "Kalonka satışı", TRANSFER_OUT: "Köçürmə (çıxış)", TRANSFER_IN: "Köçürmə (giriş)",
  DRAIN: "Boşaltma", DIRECT_SALE: "Çəndən birbaşa satış", ADJUSTMENT: "Ölçmə fərqi",
};
export const PAY_SOURCE = { MANUAL: "", COUPON_QR: "QR talon", VEHICLE: "Avtomobil kartı" };
export const PAY_MODE = { PREPAID: "Avans", CREDIT: "Nisyə" };
