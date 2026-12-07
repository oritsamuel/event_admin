export interface HulubejeResponse<T> {
  IsSuccessful: boolean;
  Data: T | null;
  ErrorMessages: string[] | null;
  AdditionalParameters: Record<string, string> | null;
}

export interface SalesReportRangeDto {
  From: string;
  To: string;
  Days: number;
}

export interface SalesReportSummaryDto {
  Revenue: number;
  Tickets: number;
  Bookings: number;
  AvgOrder: number;
}

export interface DailyRevenueDto {
  Date: string;
  Revenue: number;
  Tickets: number;
}

export interface SalesReportEventDto {
  EventCode: string;
  EventName: string;
  StartDate: string;
  EndDate: string;
  Venue: string;
  OrganizerName: string;
  ImageUrl: string;
  Capacity: number;
  Sold: number;
  Redeemed: number;
  SalesCount: number;
  Revenue: number;
  SellThroughPercent: number;
}

export interface SalesReportTierDto {
  Name: string;
  Tickets: number;
  Revenue: number;
  Percentage: number;
  AvgPrice: number;
}

export interface SalesReportPaymentChannelDto {
  Name: string;
  Revenue: number;
  Payments: number;
  Percentage: number;
}

export interface SalesReportDto {
  Range: SalesReportRangeDto;
  Summary: SalesReportSummaryDto;
  DailyRevenue: DailyRevenueDto[];
  Events: SalesReportEventDto[];
  Tiers: SalesReportTierDto[];
  PaymentChannels: SalesReportPaymentChannelDto[];
}

export interface CustomerDto {
  CustomerId: string | number;
  Name: string;
  Phone: string;
  Bookings: number;
  Tickets: number;
  TotalSpent: number;
  LastBooking: string | null;
}

export interface CustomersDto {
  TotalBuyers: number;
  RepeatBuyers: number;
  TotalCount: number;
  Page: number;
  PageSize: number;
  Items: CustomerDto[];
}

export interface CustomerBookingDto {
  VoucherId: string;
  EventCode: string;
  EventName: string;
  IssuedDate: string;
  Quantity: number;
  TicketType: string;
  Amount: number;
  State: string;
}