// C entry points around CryptoKit, called only by src/secure_enclave.rs.
//
// The private key is made inside this Mac's Secure Enclave and never leaves it.
// `dataRepresentation` is an encrypted handle that only the same enclave can use, so
// it can be kept in a file. HPKE (RFC 9180) does the encryption.
//
// Each function returns the number of bytes written to `out`, or -1.
import CryptoKit
import Foundation
import Security

private let info = Data("com.kael.bugtext credentials v1".utf8)
/// Length of a P-256 HPKE encapsulated key, stored in front of the ciphertext.
private let encapsulatedLength = 65

private func bytes(_ pointer: UnsafePointer<UInt8>?, _ count: Int) -> Data {
    guard let pointer, count > 0 else { return Data() }
    return Data(bytes: pointer, count: count)
}

private func give(_ data: Data, _ out: UnsafeMutablePointer<UInt8>, _ capacity: Int) -> Int {
    guard data.count <= capacity else { return -1 }
    data.copyBytes(to: out, count: data.count)
    return data.count
}

@_cdecl("bugtext_enclave_available")
public func enclaveAvailable() -> Bool {
    if #available(macOS 14.0, *) { return SecureEnclave.isAvailable }
    return false
}

@_cdecl("bugtext_enclave_new_key")
public func enclaveNewKey(_ out: UnsafeMutablePointer<UInt8>, _ capacity: Int) -> Int {
    guard #available(macOS 14.0, *) else { return -1 }
    // After the first unlock, so AI runs also work while the screen is locked.
    guard let access = SecAccessControlCreateWithFlags(
        nil, kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly, [.privateKeyUsage], nil),
        let key = try? SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: access)
    else { return -1 }
    return give(key.dataRepresentation, out, capacity)
}

@_cdecl("bugtext_enclave_seal")
public func enclaveSeal(
    _ key: UnsafePointer<UInt8>?, _ keyCount: Int,
    _ label: UnsafePointer<UInt8>?, _ labelCount: Int,
    _ plain: UnsafePointer<UInt8>?, _ plainCount: Int,
    _ out: UnsafeMutablePointer<UInt8>, _ capacity: Int
) -> Int {
    guard #available(macOS 14.0, *) else { return -1 }
    do {
        let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: bytes(key, keyCount))
        var sender = try HPKE.Sender(
            recipientKey: key.publicKey, ciphersuite: .P256_SHA256_AES_GCM_256, info: info)
        let sealed = try sender.seal(bytes(plain, plainCount), authenticating: bytes(label, labelCount))
        return give(sender.encapsulatedKey + sealed, out, capacity)
    } catch { return -1 }
}

@_cdecl("bugtext_enclave_open")
public func enclaveOpen(
    _ key: UnsafePointer<UInt8>?, _ keyCount: Int,
    _ label: UnsafePointer<UInt8>?, _ labelCount: Int,
    _ sealed: UnsafePointer<UInt8>?, _ sealedCount: Int,
    _ out: UnsafeMutablePointer<UInt8>, _ capacity: Int
) -> Int {
    guard #available(macOS 14.0, *), sealedCount > encapsulatedLength else { return -1 }
    do {
        let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: bytes(key, keyCount))
        let all = bytes(sealed, sealedCount)
        var recipient = try HPKE.Recipient(
            privateKey: key, ciphersuite: .P256_SHA256_AES_GCM_256, info: info,
            encapsulatedKey: all.prefix(encapsulatedLength))
        let plain = try recipient.open(
            Data(all.dropFirst(encapsulatedLength)), authenticating: bytes(label, labelCount))
        return give(plain, out, capacity)
    } catch { return -1 }
}
