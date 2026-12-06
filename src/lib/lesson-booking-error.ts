export function getLessonBookingError(message: string): string {
    switch (message) {
        case "Insufficient lesson credits":
            return "There are not enough lesson credits to book this lesson.";

        case "Invalid prepaid lesson duration":
            return "Please select the configured prepaid lesson duration.";

        case "Prepaid lessons must be created as confirmed":
            return "This prepaid lesson could not be scheduled.";

        default:
            return message;
    }
}