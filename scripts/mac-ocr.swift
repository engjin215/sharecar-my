import Foundation
import Vision
import AppKit

guard CommandLine.arguments.count > 1 else {
    fputs("Usage: mac-ocr <image-path>\n", stderr)
    exit(1)
}

let imagePath = CommandLine.arguments[1]
let imageUrl = URL(fileURLWithPath: imagePath)

guard let nsImage = NSImage(contentsOf: imageUrl),
      let cgImage = nsImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("Failed to load image at \(imagePath)\n", stderr)
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
request.recognitionLanguages = ["en-US", "zh-Hans"]

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
do {
    try handler.perform([request])
    let observations = request.results ?? []

    // Sort top-to-bottom (Vision Y=1 is top, Y=0 is bottom)
    let sorted = observations.sorted { $0.boundingBox.midY > $1.boundingBox.midY }

    // Group observations on the same horizontal row (within 0.018 normalized height)
    var rows: [[VNRecognizedTextObservation]] = []
    for obs in sorted {
        if let lastIdx = rows.indices.last,
           let ref = rows[lastIdx].first,
           abs(ref.boundingBox.midY - obs.boundingBox.midY) < 0.018 {
            rows[lastIdx].append(obs)
        } else {
            rows.append([obs])
        }
    }

    for row in rows {
        let leftToRight = row.sorted { $0.boundingBox.minX < $1.boundingBox.minX }
        let line = leftToRight
            .compactMap { $0.topCandidates(1).first?.string }
            .joined(separator: " ")
        if !line.isEmpty {
            print(line)
        }
    }
} catch {
    fputs("OCR error: \(error)\n", stderr)
    exit(1)
}
