package backup

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
)

func jsonDecode(data []byte, value any) error { return json.Unmarshal(data, value) }

type uploadSummary struct {
	ID    string `json:"snapshot_id"`
	Bytes int64  `json:"total_bytes_processed"`
	Added int64  `json:"data_added"`
	// Skipped names the chosen items their apps no longer declare.
	Skipped []string `json:"-"`
	// Holds is what the copy contains, item by item.
	Holds Holds `json:"-"`
}

func completedSnapshot(data []byte) (uploadSummary, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	for {
		var message struct {
			Type string `json:"message_type"`
			uploadSummary
		}
		if err := decoder.Decode(&message); err != nil {
			if err == io.EOF {
				break
			}
			return uploadSummary{}, fmt.Errorf("cannot read backup result: %w", err)
		}
		if message.Type == "summary" && snapshotID.MatchString(message.ID) {
			return message.uploadSummary, nil
		}
	}
	return uploadSummary{}, fmt.Errorf("restic did not report a complete snapshot")
}
