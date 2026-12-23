import {
  boolean,
  check,
  enum_,
  minLength,
  object,
  optional,
  pipe,
  string,
} from 'valibot'

export const EnquiryStatusEnum = enum_({
  OPEN: 'OPEN',
  FOLLOW_UP_1: 'FOLLOW_UP_1',
  FOLLOW_UP_2: 'FOLLOW_UP_2',
  CLOSED_WON: 'CLOSED_WON',
  CLOSED_LOST: 'CLOSED_LOST',
})

export const EnquiryPriorityEnum = enum_({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  URGENT: 'URGENT',
})

const customerName = pipe(string(), minLength(1, 'Customer name is required'))
const mobile = pipe(string(), minLength(1, 'Mobile number is required'))
// Notes are stored as HTML from the rich text editor. An empty editor still
// produces "<p></p>", so validate the visible text rather than the markup.
const requirementsNotes = pipe(
  string(),
  minLength(1, 'Requirements notes are required'),
  check(
    (value) => value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0,
    'Requirements notes are required',
  ),
)

export const CreateCustomerEnquirySchema = object({
  customerName,
  mobile,
  requirementsNotes,
  status: optional(EnquiryStatusEnum),
  priority: optional(EnquiryPriorityEnum),
  closeReason: optional(string()),
  isActive: optional(boolean()),
})

export const UpdateCustomerEnquirySchema = object({
  customerName: optional(customerName),
  mobile: optional(mobile),
  requirementsNotes: optional(requirementsNotes),
  status: optional(EnquiryStatusEnum),
  priority: optional(EnquiryPriorityEnum),
  closeReason: optional(string()),
  isActive: optional(boolean()),
  followUpDueDate: optional(string()),
})

export type CreateCustomerEnquiryFormData = {
  customerName: string
  mobile: string
  requirementsNotes: string
  status?: 'OPEN' | 'FOLLOW_UP_1' | 'FOLLOW_UP_2' | 'CLOSED_WON' | 'CLOSED_LOST'
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
  closeReason?: string
  isActive?: boolean
}

export type UpdateCustomerEnquiryFormData = Partial<CreateCustomerEnquiryFormData> & {
  followUpDueDate?: string
}
