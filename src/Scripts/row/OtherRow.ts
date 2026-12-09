import { Strings } from "../Strings";
import { Row } from "./Row";

export class OtherRow extends Row {
    constructor(number: number, header: string, value: string) {
        super(header, "", header);  // headerName is same as header for OtherRow
        this.number = number;
        this.value = value;
        this.url = Strings.mapHeaderToURL(header);
    }

    number: number;
    public override get id(): string { return this.header + "_" + this.number + "_id"; }

    override toString() {
        return this.header + ": " + this.value;
    }
}
