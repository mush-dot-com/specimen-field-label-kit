export class DatasetValidationError extends Error {
    issues;
    constructor(issues) {
        super(`Invalid geo dataset: ${issues.join("; ")}`);
        this.name = "DatasetValidationError";
        this.issues = Object.freeze([...issues]);
    }
}
